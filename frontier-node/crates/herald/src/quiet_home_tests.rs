//! Q-P2F5-3 (`/`, `/frontier`, `/frontier/` → the game page) and Q-P2W4N-2 (quiet answers for the optional
//! surfaces a herald does not have), through the whole router and without a listener.
use super::*;
use crate::{clash::Provisional, fold::FoldCfg};
use fclient::ports::ChainInfo;
use hyper::service::Service;

fn app(web: Option<PathBuf>) -> Shared {
    let out = || Out::new("/dev/null/quiet-home-inert");
    let fold = Fold::new(
        FoldCfg {
            program: Address::new_from_array([0x5e; 32]),
            season_id: 4,
            builder: Arc::new(Provisional),
            exact_post: true,
        },
        out(),
    );
    let (diffs, _) = broadcast::channel(1);
    let mut app = App::new(
        Arc::new(RwLock::new(fold)),
        out(),
        SeasonStatic {
            cluster: "localnet".into(),
            quotas: json!({}),
            drand: ChainInfo {
                public_key: [0; 96],
                period: 3,
                genesis_time: 0,
                genesis_seed: [0; 32],
                chain_hash: [0; 32],
                scheme: "unused".into(),
                beacon_id: "unused".into(),
            },
        },
        diffs,
    );
    app.web = web;
    Arc::new(app)
}

/// `(status, Location, body)` of one request to the router.
async fn ask(app: &Shared, method: Method, target: &str) -> (StatusCode, Option<String>, Vec<u8>) {
    let req = Request::builder()
        .method(method)
        .uri(target)
        .header(header::HOST, "127.0.0.1:41500")
        .body(Body::empty())
        .unwrap();
    let res = hyper_util::service::TowerToHyperService::new(router(app.clone()))
        .call(req)
        .await
        .unwrap();
    assert_eq!(res.headers()[header::X_CONTENT_TYPE_OPTIONS], "nosniff");
    let loc = res
        .headers()
        .get(header::LOCATION)
        .map(|v| v.to_str().unwrap().to_string());
    let status = res.status();
    let body = axum::body::to_bytes(res.into_body(), 100_000)
        .await
        .unwrap();
    (status, loc, body.to_vec())
}

async fn get(app: &Shared, target: &str) -> (StatusCode, Option<String>, Vec<u8>) {
    ask(app, Method::GET, target).await
}

fn tree(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("herald-quiet-home-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    std::fs::write(d.join("index.html"), "<!doctype html><title>OLD</title>").unwrap();
    std::fs::write(d.join("app.mjs"), "export {};").unwrap();
    d
}

#[tokio::test]
async fn home_and_frontier_redirect_to_the_game_page_one_directory_down() {
    // the production tree (`--web permutation-server/web`): an older page at the root, the game in frontier/
    let d = tree("nested");
    std::fs::create_dir_all(d.join("frontier")).unwrap();
    std::fs::write(
        d.join("frontier/index.html"),
        "<!doctype html><title>GAME</title>",
    )
    .unwrap();
    std::fs::write(d.join("frontier/app.mjs"), "export const g = 1;").unwrap();
    let app = app(Some(d.clone()));
    for (target, want) in [
        ("/", "/frontier/frontier/"),
        ("/frontier", "/frontier/frontier/"),
        ("/frontier/", "/frontier/frontier/"),
        ("/?lang=en", "/frontier/frontier/?lang=en"),
        ("/frontier?lang=en", "/frontier/frontier/?lang=en"),
        (
            "/frontier/?war=1&seed=5&lang=ja",
            "/frontier/frontier/?war=1&seed=5&lang=ja",
        ),
        ("/?", "/frontier/frontier/"),
    ] {
        let (status, loc, body) = get(&app, target).await;
        assert_eq!(
            (status, loc.as_deref()),
            (StatusCode::FOUND, Some(want)),
            "{target}"
        );
        assert!(body.is_empty(), "{target}");
    }
    // the game page and every file under /frontier/ as before (the old page too, by its file name)
    for (target, has) in [
        ("/frontier/frontier/", "GAME"),
        ("/frontier/frontier/index.html", "GAME"),
        ("/frontier/frontier/?lang=en", "GAME"),
        ("/frontier/frontier/app.mjs", "const g"),
        ("/frontier/index.html", "OLD"),
        ("/frontier/app.mjs", "export {}"),
    ] {
        let (status, loc, body) = get(&app, target).await;
        assert_eq!((status, loc), (StatusCode::OK, None), "{target}");
        assert!(String::from_utf8_lossy(&body).contains(has), "{target}");
    }
    assert_eq!(
        get(&app, "/frontier/frontier/nope.mjs").await.0,
        StatusCode::NOT_FOUND
    );
    let _ = std::fs::remove_dir_all(&d);
}

#[tokio::test]
async fn a_web_tree_that_is_the_game_itself_keeps_frontier_as_its_page() {
    // `--web permutation-server/web/frontier` (scripts/load/stack.mjs) and the tests' small trees: no frontier/ in it
    let d = tree("flat");
    let app = app(Some(d.clone()));
    for target in ["/", "/frontier"] {
        let (status, loc, _) = get(&app, target).await;
        assert_eq!(
            (status, loc.as_deref()),
            (StatusCode::FOUND, Some("/frontier/")),
            "{target}"
        );
    }
    let (status, loc, body) = get(&app, "/frontier/").await;
    assert_eq!((status, loc), (StatusCode::OK, None));
    assert!(String::from_utf8_lossy(&body).contains("OLD"));
    // a directory named frontier without a page in it is not a game page
    std::fs::create_dir_all(d.join("frontier")).unwrap();
    assert_eq!(get(&app, "/frontier/").await.0, StatusCode::OK);
    let _ = std::fs::remove_dir_all(&d);
    // no --web at all: as before
    let app = self::app(None);
    assert_eq!(
        get(&app, "/").await.1.as_deref(),
        Some("/frontier/"),
        "no page to lead to"
    );
    let (status, _, body) = get(&app, "/frontier/").await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert!(String::from_utf8_lossy(&body).contains("NoWebClient"));
}

/// The herald serves the page, too. When its archive is damaged the page still comes, and says why there is no world;
/// before, the herald ended and its address was dead.
#[tokio::test]
async fn a_herald_without_a_world_serves_the_page_and_says_why() {
    let d = tree("down");
    let mut app = app(Some(d.clone()));
    Arc::get_mut(&mut app).unwrap().down = Some("ArchiveRefused");
    for target in ["/h/status", "/h/season", "/h/ws", "/h/chat/info", "/h/x"] {
        let (status, _, body) = get(&app, target).await;
        assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE, "{target}");
        let body: Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(body, json!({"ok": false, "code": "ArchiveRefused"}));
    }
    assert_eq!(get(&app, "/").await.0, StatusCode::FOUND);
    for target in ["/frontier/", "/frontier/app.mjs"] {
        assert_eq!(get(&app, target).await.0, StatusCode::OK, "{target}");
    }
    // The gateway is another process: its answers pass as ever (here: none).
    let (_, _, body) = get(&app, "/gw/x").await;
    assert!(!String::from_utf8_lossy(&body).contains("ArchiveRefused"));
    let _ = std::fs::remove_dir_all(&d);
}

#[tokio::test]
async fn optional_surfaces_that_are_off_answer_quietly() {
    let app = app(None);
    // no co-op board on a herald: the page's two reads are 204 (hud/coopboard.mjs, hud/coopoutcomes.mjs: "not here")
    for target in ["/coop/config", "/coop/outcomes", "/coop/outcomes?x=1"] {
        let (status, loc, body) = get(&app, target).await;
        assert_eq!((status, loc), (StatusCode::NO_CONTENT, None), "{target}");
        assert!(body.is_empty(), "{target}");
    }
    // … and nothing else under /coop/ is made up
    for target in ["/coop", "/coop/", "/coop/view", "/coop/config/x"] {
        assert_eq!(get(&app, target).await.0, StatusCode::NOT_FOUND, "{target}");
    }
    assert_eq!(
        ask(&app, Method::POST, "/coop/config").await.0,
        StatusCode::METHOD_NOT_ALLOWED
    );
    // the chat that is off (no --chat-dir): its "is it on?" read says so in a 200 (hud/nationchat.mjs: ChatOff);
    // every other chat path is 404 ChatOff as before
    assert!(app.chat.is_none());
    let (status, _, body) = get(&app, "/h/chat/info").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        serde_json::from_slice::<Value>(&body).unwrap(),
        json!({"ok": false, "code": "ChatOff"})
    );
    for (method, target) in [
        (Method::POST, "/h/chat/post"),
        (Method::POST, "/h/chat/read"),
        (Method::POST, "/h/chat/report"),
        (Method::GET, "/h/chat/admin/reports"),
    ] {
        let (status, _, body) = ask(&app, method, target).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{target}");
        assert!(
            String::from_utf8_lossy(&body).contains("ChatOff"),
            "{target}"
        );
    }
}
