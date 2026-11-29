//! ⑪(b) slice 4 (plan `docs/design/extensions/item11b-plan.md` §6.4): what
//! the page shows before a player grants a declarative extension. Feature
//! `ext-preview`, OFF in every committed module (`frontier.wasm`,
//! `frontier-v2.wasm`, `frontier-v3.wasm`); built only into a scratch module
//! by `scripts/build-wasm-preview.sh`.
//!
//! Two exports, the crate's frame protocol (borsh in, borsh out):
//!
//! * [`ext_describe`] — the **machine-made** text of a body: built from the
//!   body bytes alone, English first and Japanese, so it cannot say more or
//!   less than what will run (owner Q-11B-5 = A). The author's free text is
//!   never an input. The only author-chosen text is a short name
//!   ([`check_name`]): at most [`MAX_NAME`] bytes, refused when it holds a
//!   control, invisible, bidi-control, private-use or markup character; it is
//!   returned apart from the lines (which never contain a byte of it) with a
//!   flag when it has right-to-left letters, so the page can isolate it.
//! * [`ext_dry_run`] — one call of one entry against a given state, run by
//!   `permutation_rules::frontier::effects::run`: the ONE interpreter (the
//!   program, ext-kernel and the verifier's `replay` run the same function).
//!   Nothing here evaluates an op.
//!
//! Neither export reads or answers a hash of a step or an instance (the
//! step-chain head, `content_hash`, `state_hash`): their format is open
//! (Q-11B2-1), and a preview does not need them.

use crate::{Answer, BAD_INPUT};
use borsh::{BorshDeserialize, BorshSerialize};
use permutation_rules::frontier::effects::{
    self, Body, Cmp, EffectError, Instance, Op, Operand, NO_STEP,
};
use permutation_rules::frontier::holding::{Holding, Resource, RESOURCES};

/// The preview's own version (`ext_preview_version` answers it).
pub const PREVIEW_VERSION: u32 = 1;
/// The longest author name, in bytes (WXM1's `MAX_NAME`).
pub const MAX_NAME: usize = 32;

// ------------------------------------------------------------------ types

#[derive(Clone, Debug, PartialEq, Eq, BorshSerialize, BorshDeserialize)]
pub struct DescribeArgs {
    /// The body bytes (WXM1 after its header; `effects::Body::decode`).
    pub body: Vec<u8>,
    /// The author's short name as stored (raw bytes; empty = none).
    pub author_name: Vec<u8>,
}

/// `verdict` of a description.
pub const RUNNABLE: u8 = 0;
/// The body names an op this version does not run (Burn 0x06, Emit 0x07).
pub const NOT_IN_SLICE: u8 = 1;
/// The body names an op (or an operand kind or comparison) nobody knows.
pub const UNKNOWN_OP: u8 = 2;
/// The body is not a valid body for another reason (`error` says which).
pub const INVALID: u8 = 3;

/// `author` of a description.
pub const NAME_SHOWN: u8 = 0;
pub const NAME_NONE: u8 = 1;
pub const NAME_REFUSED: u8 = 2;

#[derive(Clone, Debug, PartialEq, Eq, BorshSerialize, BorshDeserialize)]
pub struct Description {
    pub verdict: u8,
    /// [`error_code`] of the decode error (0 when runnable).
    pub error: u8,
    pub author: u8,
    /// The name when `author` = [`NAME_SHOWN`], else empty.
    pub author_name: String,
    /// The name has right-to-left letters: show it isolated (`<bdi>`).
    pub author_rtl: bool,
    /// [`NameRefusal`] code when `author` = [`NAME_REFUSED`], else 0.
    pub author_refusal: u8,
    /// Machine-made lines, English. Never a byte of the author's input.
    pub en: Vec<String>,
    /// The same lines in Japanese.
    pub ja: Vec<String>,
    /// Per resource: the most one call may lock (milli; the body's cap).
    pub max_lock_per_call: [i64; RESOURCES],
    pub locks: bool,
    pub releases: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, BorshSerialize, BorshDeserialize)]
pub struct DryRunArgs {
    pub body: Vec<u8>,
    pub entry: u8,
    pub args: Vec<i64>,
    pub now_ts: i64,
    /// The caller's instance before the call (`seq`, `fields`, `escrow`).
    /// Its step-chain head is not an input: a run's result does not depend
    /// on it, and its format is open (Q-11B2-1).
    pub seq: u64,
    pub fields: Vec<i64>,
    pub escrow: [i64; RESOURCES],
    pub holding: Holding,
}

#[derive(Clone, Debug, PartialEq, Eq, BorshSerialize, BorshDeserialize)]
pub struct DryRun {
    /// The call would succeed.
    pub ok: bool,
    /// [`error_code`] of the refusal (decode or run; 0 when `ok`).
    pub error: u8,
    /// The instance after the call (unchanged input when refused).
    pub seq: u64,
    pub fields: Vec<i64>,
    pub escrow: [i64; RESOURCES],
    /// What `effects::run` reports (0 each when refused).
    pub holding_delta: [i64; RESOURCES],
    pub escrow_delta: [i64; RESOURCES],
    pub locked: [i64; RESOURCES],
    /// The holding's settled stock at `now_ts` after the call (before it
    /// when refused, or when the holding cannot settle at `now_ts`: then
    /// `error` says why).
    pub stock_after: [i64; RESOURCES],
    pub en: Vec<String>,
    pub ja: Vec<String>,
}

// ------------------------------------------------------------------ errors

/// Every `EffectError`, numbered from 1 in declaration order (0 = none).
pub const ERRORS: [EffectError; 20] = [
    EffectError::TooLarge,
    EffectError::Malformed,
    EffectError::UnknownOp,
    EffectError::NotInSlice,
    EffectError::BadReference,
    EffectError::BadBounds,
    EffectError::TooManyOps,
    EffectError::DuplicateEntry,
    EffectError::NoEntry,
    EffectError::ArgCount,
    EffectError::ArgBounds,
    EffectError::StateShape,
    EffectError::RequireFailed,
    EffectError::FieldBounds,
    EffectError::NegativeAmount,
    EffectError::PayCap,
    EffectError::Insufficient,
    EffectError::EscrowInsufficient,
    EffectError::TimeReversed,
    EffectError::Overflow,
];

pub fn error_code(e: EffectError) -> u8 {
    // Exhaustive on purpose: a new variant must get a number and a text.
    match e {
        EffectError::TooLarge => 1,
        EffectError::Malformed => 2,
        EffectError::UnknownOp => 3,
        EffectError::NotInSlice => 4,
        EffectError::BadReference => 5,
        EffectError::BadBounds => 6,
        EffectError::TooManyOps => 7,
        EffectError::DuplicateEntry => 8,
        EffectError::NoEntry => 9,
        EffectError::ArgCount => 10,
        EffectError::ArgBounds => 11,
        EffectError::StateShape => 12,
        EffectError::RequireFailed => 13,
        EffectError::FieldBounds => 14,
        EffectError::NegativeAmount => 15,
        EffectError::PayCap => 16,
        EffectError::Insufficient => 17,
        EffectError::EscrowInsufficient => 18,
        EffectError::TimeReversed => 19,
        EffectError::Overflow => 20,
    }
}

/// (English, Japanese) for one error, as a whole sentence.
pub fn error_text(e: EffectError) -> (&'static str, &'static str) {
    match e {
        EffectError::TooLarge => (
            "It is larger than an extension may be.",
            "拡張に許される大きさを超えています。",
        ),
        EffectError::Malformed => (
            "Its bytes are not in the one allowed form.",
            "バイト列が決められた形になっていません。",
        ),
        EffectError::UnknownOp => (
            "It uses an operation the game does not know.",
            "ゲームが知らない操作を使っています。",
        ),
        EffectError::NotInSlice => (
            "It uses an operation this version of the game does not run (Burn or Emit).",
            "このゲームの版では動かない操作（Burn または Emit）を使っています。",
        ),
        EffectError::BadReference => (
            "It refers to a number, input or resource it does not have.",
            "持っていない数・入力・資源を参照しています。",
        ),
        EffectError::BadBounds => (
            "One of its limits is impossible.",
            "上限・下限のどれかが成り立ちません。",
        ),
        EffectError::TooManyOps => (
            "An action has no steps or too many steps.",
            "手順が無い、または多すぎる動作があります。",
        ),
        EffectError::DuplicateEntry => (
            "Two actions have the same number.",
            "同じ番号の動作が二つあります。",
        ),
        EffectError::NoEntry => (
            "There is no action with this number.",
            "この番号の動作はありません。",
        ),
        EffectError::ArgCount => ("The number of inputs is wrong.", "入力の数が違います。"),
        EffectError::ArgBounds => (
            "An input is outside its allowed range.",
            "入力が許される範囲の外です。",
        ),
        EffectError::StateShape => (
            "Your saved numbers do not match this extension.",
            "保存されている数がこの拡張と合いません。",
        ),
        EffectError::RequireFailed => (
            "A condition of the action is not met.",
            "動作の条件を満たしていません。",
        ),
        EffectError::FieldBounds => (
            "A number would leave its allowed range.",
            "数が許される範囲から外れます。",
        ),
        EffectError::NegativeAmount => ("An amount would be negative.", "量が負になります。"),
        EffectError::PayCap => (
            "It would lock more than one use may lock.",
            "一回で預けられる量を超えます。",
        ),
        EffectError::Insufficient => (
            "Your holding does not have enough.",
            "拠点の在庫が足りません。",
        ),
        EffectError::EscrowInsufficient => (
            "Your escrow here does not have enough.",
            "ここでの預かりが足りません。",
        ),
        EffectError::TimeReversed => (
            "The time is before your holding's last update.",
            "時刻が拠点の最後の更新より前です。",
        ),
        EffectError::Overflow => ("A number would overflow.", "数があふれます。"),
    }
}

// ------------------------------------------------------------------ names

/// Why an author name is not shown.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NameRefusal {
    TooLong = 1,
    NotUtf8 = 2,
    Control = 3,
    /// Invisible, format or bidi-control characters (Trojan Source, CVE-2021-42574).
    Invisible = 4,
    /// A space other than U+0020 / U+3000, at either end, or two in a row.
    Spacing = 5,
    /// `<`, `>`, `&`, `"`, `'` or a backtick.
    Markup = 6,
    /// More than two combining marks on one letter.
    Combining = 7,
    /// Private-use, noncharacter or tag characters.
    Private = 8,
}

fn in_any(c: u32, ranges: &[(u32, u32)]) -> bool {
    ranges.iter().any(|&(a, b)| a <= c && c <= b)
}

/// Format, bidi-control and invisible characters (Unicode Cf and the
/// fillers that render as nothing), listed by range.
const INVISIBLE: &[(u32, u32)] = &[
    (0x00AD, 0x00AD),
    (0x034F, 0x034F),
    (0x061C, 0x061C),
    (0x115F, 0x1160),
    (0x17B4, 0x17B5),
    (0x180B, 0x180F),
    (0x200B, 0x200F),
    (0x202A, 0x202E),
    (0x2060, 0x206F),
    (0x3164, 0x3164),
    (0xFE00, 0xFE0F),
    (0xFEFF, 0xFEFF),
    (0xFFA0, 0xFFA0),
    (0xFFF0, 0xFFFB),
    (0x110BD, 0x110BD),
    (0x1BCA0, 0x1BCA3),
    (0x1D173, 0x1D17A),
    (0xE0100, 0xE01EF),
];
const SPACES: &[(u32, u32)] = &[
    (0x00A0, 0x00A0),
    (0x1680, 0x1680),
    (0x2000, 0x200A),
    (0x2028, 0x2029),
    (0x202F, 0x202F),
    (0x205F, 0x205F),
];
const PRIVATE: &[(u32, u32)] = &[
    (0xE000, 0xF8FF),
    (0xFDD0, 0xFDEF),
    (0xE0000, 0xE007F),
    (0xF0000, 0x10FFFF),
];
const COMBINING: &[(u32, u32)] = &[
    (0x0300, 0x036F),
    (0x0483, 0x0489),
    (0x1AB0, 0x1AFF),
    (0x1DC0, 0x1DFF),
    (0x20D0, 0x20FF),
    (0xFE20, 0xFE2F),
];
/// Right-to-left scripts (Hebrew, Arabic, Syriac, Thaana, NKo, ... and
/// their presentation forms).
const RTL: &[(u32, u32)] = &[
    (0x0590, 0x08FF),
    (0xFB1D, 0xFDFF),
    (0xFE70, 0xFEFE),
    (0x10800, 0x10FFF),
    (0x1E800, 0x1EFFF),
];

/// The author name the page may show (small, next to the machine text).
/// `Ok(None)` = no name given; `Ok(Some((name, rtl)))` = shown.
pub fn check_name(raw: &[u8]) -> Result<Option<(String, bool)>, NameRefusal> {
    if raw.is_empty() {
        return Ok(None);
    }
    if raw.len() > MAX_NAME {
        return Err(NameRefusal::TooLong);
    }
    let s = core::str::from_utf8(raw).map_err(|_| NameRefusal::NotUtf8)?;
    let mut rtl = false;
    let mut marks = 0;
    let mut prev_space = true; // a leading space is refused
    for ch in s.chars() {
        let c = ch as u32;
        if ch.is_control() {
            return Err(NameRefusal::Control);
        }
        if in_any(c, INVISIBLE) {
            return Err(NameRefusal::Invisible);
        }
        if in_any(c, PRIVATE) || (c & 0xFFFE) == 0xFFFE {
            return Err(NameRefusal::Private);
        }
        if matches!(ch, '<' | '>' | '&' | '"' | '\'' | '`') {
            return Err(NameRefusal::Markup);
        }
        let space = ch == ' ' || ch == '\u{3000}';
        if in_any(c, SPACES) || (space && prev_space) {
            return Err(NameRefusal::Spacing);
        }
        prev_space = space;
        if in_any(c, COMBINING) {
            marks += 1;
            if marks > 2 {
                return Err(NameRefusal::Combining);
            }
        } else {
            marks = 0;
        }
        rtl |= in_any(c, RTL);
    }
    if prev_space {
        return Err(NameRefusal::Spacing);
    }
    Ok(Some((s.into(), rtl)))
}

// ------------------------------------------------------------------ words

/// Resource names (English, Japanese). The Horses slot holds arms in the
/// S1 rules the world-4 lane derives from (`frontier::arms::ARMS`).
fn res(r: u8) -> (&'static str, &'static str) {
    match Resource::ALL.get(r as usize) {
        Some(Resource::Food) => ("Food", "食料"),
        Some(Resource::Wood) => ("Wood", "木材"),
        Some(Resource::Stone) => ("Stone", "石材"),
        Some(Resource::Ore) => ("Ore", "鉱石"),
        Some(Resource::Horses) => ("Arms", "兵器"),
        Some(Resource::Gold) => ("Gold", "金"),
        Some(Resource::Science) => ("Science", "学術"),
        Some(Resource::Influence) => ("Influence", "影響力"),
        // A validated body never names one (BadReference).
        None => ("?", "?"),
    }
}

/// Milli-units as units: 1500 → "1.5", -250 → "-0.25", 7 → "0.007".
pub fn units(m: i64) -> String {
    let neg = m < 0;
    let a = m.unsigned_abs();
    let (i, f) = (a / 1000, a % 1000);
    let mut s = format!("{}{i}", if neg { "-" } else { "" });
    if f != 0 {
        let frac = format!("{f:03}");
        s.push('.');
        s.push_str(frac.trim_end_matches('0'));
    }
    s
}

/// A value as a Require or Set/Add operand (a plain number).
fn value(o: &Operand) -> (String, String) {
    match *o {
        Operand::Const(v) => (format!("{v}"), format!("{v}")),
        Operand::Arg(i) => (format!("input a{i}"), format!("入力 a{i}")),
        Operand::Field(i) => (format!("your number n{i}"), format!("あなたの数 n{i}")),
        Operand::NowBell => (
            "the current bell (10-minute count)".into(),
            "現在の鐘（10 分ごとの通し番号）".into(),
        ),
        Operand::Escrow(r) => {
            let (en, ja) = res(r);
            (
                format!("your {en} escrow here (in thousandths)"),
                format!("ここでのあなたの{ja}の預かり（1/1000 単位）"),
            )
        }
    }
}

/// A value as a Lock/Release amount (milli of one resource).
fn amount(o: &Operand, r: u8) -> (String, String) {
    let (en, ja) = res(r);
    match *o {
        Operand::Const(v) => (format!("{} {en}", units(v)), format!("{ja} {}", units(v))),
        Operand::Escrow(e) if e == r => (
            format!("all your {en} escrow here"),
            format!("ここでの{ja}の預かり全部"),
        ),
        _ => {
            let (ven, vja) = value(o);
            (
                format!("{ven} thousandths of {en}"),
                format!("{ja}（{vja} × 1/1000）"),
            )
        }
    }
}

fn cmp_words(c: Cmp) -> (&'static str, &'static str) {
    match c {
        Cmp::Eq => ("equals", "と等しい"),
        Cmp::Ne => ("is not", "と等しくない"),
        Cmp::Lt => ("is less than", "より小さい"),
        Cmp::Le => ("is at most", "以下の"),
        Cmp::Gt => ("is more than", "より大きい"),
        Cmp::Ge => ("is at least", "以上の"),
    }
}

/// One op in words (English, Japanese).
pub fn op_line(op: &Op) -> (String, String) {
    match op {
        Op::Require(c, a, b) => {
            let ((aen, aja), (ben, bja), (cen, cja)) = (value(a), value(b), cmp_words(*c));
            (
                format!("only if {aen} {cen} {ben}; otherwise the action is refused"),
                format!("{aja} が {bja} {cja}ときだけ。そうでなければ動作は拒否されます"),
            )
        }
        Op::Set(f, x) => {
            let (xen, xja) = value(x);
            (
                format!("sets your number n{f} to {xen}"),
                format!("あなたの数 n{f} を {xja} にする"),
            )
        }
        Op::Add(f, x) => {
            let (xen, xja) = value(x);
            (
                format!("adds {xen} to your number n{f}"),
                format!("あなたの数 n{f} に {xja} を足す"),
            )
        }
        Op::Lock(r, x) => {
            let (aen, aja) = amount(x, *r);
            (
                format!("locks {aen}: moves it from your holding into your escrow here (it stays yours)"),
                format!("{aja} を預ける：拠点からここでのあなたの預かりへ移します（あなたのものです）"),
            )
        }
        Op::Release(r, x) => {
            let (aen, aja) = amount(x, *r);
            (
                format!("returns {aen} from your escrow here to your holding"),
                format!("{aja} を返す：ここでの預かりから拠点へ戻します"),
            )
        }
    }
}

struct Lines {
    en: Vec<String>,
    ja: Vec<String>,
}

impl Lines {
    fn push(&mut self, (en, ja): (String, String)) {
        self.en.push(en);
        self.ja.push(ja);
    }
    fn fixed(&mut self, en: &str, ja: &str) {
        self.push((en.into(), ja.into()));
    }
}

const HEAD_EN: &str =
    "What this extension does (written by the game from its bytes; the author's own words are not shown):";
const HEAD_JA: &str =
    "この拡張がすること（ゲームがバイト列から書いた文です。作者の文は表示しません）：";

fn body_lines(b: &Body) -> (Lines, bool, bool) {
    let mut l = Lines {
        en: Vec::new(),
        ja: Vec::new(),
    };
    l.fixed(HEAD_EN, HEAD_JA);
    if b.fields.is_empty() {
        l.push((
            format!(
                "It keeps no numbers of its own (at most {} players).",
                b.max_instances
            ),
            format!(
                "自分の数は持ちません（使える人は最大 {} 人）。",
                b.max_instances
            ),
        ));
    } else {
        l.push((
            format!(
                "It keeps {} number(s) for each player who uses it (at most {} players):",
                b.fields.len(),
                b.max_instances
            ),
            format!(
                "使う人ごとに {} 個の数を持ちます（使える人は最大 {} 人）：",
                b.fields.len(),
                b.max_instances
            ),
        ));
        for (i, f) in b.fields.iter().enumerate() {
            l.push((
                format!("  n{i}: from {} to {}, starts at {}", f.min, f.max, f.init),
                format!("  n{i}：{} から {} まで、最初は {}", f.min, f.max, f.init),
            ));
        }
    }
    for (r, c) in b.pay_cap.iter().enumerate() {
        if *c > 0 {
            let (en, ja) = res(r as u8);
            l.push((
                format!(
                    "One use can lock at most {} {en} from your holding.",
                    units(*c)
                ),
                format!(
                    "一回の使用で拠点から預けられる{ja}は最大 {} です。",
                    units(*c)
                ),
            ));
        }
    }
    let (mut locks, mut releases) = (false, false);
    for e in &b.entries {
        if e.args.is_empty() {
            l.push((
                format!("Action {} (no input):", e.id),
                format!("動作 {}（入力なし）：", e.id),
            ));
        } else {
            let en: Vec<String> = e
                .args
                .iter()
                .enumerate()
                .map(|(i, a)| format!("a{i} from {} to {}", a.min, a.max))
                .collect();
            let ja: Vec<String> = e
                .args
                .iter()
                .enumerate()
                .map(|(i, a)| format!("a{i} は {} から {}", a.min, a.max))
                .collect();
            l.push((
                format!("Action {} (you give {}):", e.id, en.join(", ")),
                format!("動作 {}（入力：{}）：", e.id, ja.join("、")),
            ));
        }
        for op in &e.ops {
            locks |= matches!(op, Op::Lock(..));
            releases |= matches!(op, Op::Release(..));
            let (en, ja) = op_line(op);
            l.push((format!("  - {en}"), format!("  - {ja}")));
        }
    }
    l.fixed(
        "Each action happens completely or not at all.",
        "動作はすべて行われるか、何も起きないかのどちらかです。",
    );
    l.fixed(
        "It cannot create or destroy resources, take anything from another player, or call any other program.",
        "資源を作ることも消すことも、他の人から取ることも、他のプログラムを呼ぶこともできません。",
    );
    if locks && !releases {
        l.fixed(
            "Warning: no action returns what is locked; it comes back only when you withdraw it.",
            "注意：預けたものを返す動作がありません。戻るのは、あなたが引き出したときだけです。",
        );
    }
    (l, locks, releases)
}

/// The description of a body (pure; [`ext_describe`] frames it).
pub fn describe(a: &DescribeArgs) -> Description {
    let (author, author_name, author_rtl, author_refusal) = match check_name(&a.author_name) {
        Ok(None) => (NAME_NONE, String::new(), false, 0),
        Ok(Some((n, rtl))) => (NAME_SHOWN, n, rtl, 0),
        Err(r) => (NAME_REFUSED, String::new(), false, r as u8),
    };
    let mut d = Description {
        verdict: RUNNABLE,
        error: 0,
        author,
        author_name,
        author_rtl,
        author_refusal,
        en: Vec::new(),
        ja: Vec::new(),
        max_lock_per_call: [0; RESOURCES],
        locks: false,
        releases: false,
    };
    match Body::decode(&a.body) {
        Ok(b) => {
            let (l, locks, releases) = body_lines(&b);
            d.en = l.en;
            d.ja = l.ja;
            d.max_lock_per_call = b.pay_cap;
            d.locks = locks;
            d.releases = releases;
        }
        Err(e) => {
            d.verdict = match e {
                EffectError::NotInSlice => NOT_IN_SLICE,
                EffectError::UnknownOp => UNKNOWN_OP,
                _ => INVALID,
            };
            d.error = error_code(e);
            let (en, ja) = error_text(e);
            d.en = vec![
                format!("This extension cannot be used: {en}"),
                "Nothing in it can run, so nothing is shown.".into(),
            ];
            d.ja = vec![
                format!("この拡張は使えません：{ja}"),
                "どの部分も動かないので、内容は表示しません。".into(),
            ];
        }
    }
    d.en.push(name_line_en(&d));
    d.ja.push(name_line_ja(&d));
    d
}

fn name_line_en(d: &Description) -> String {
    match d.author {
        NAME_SHOWN => {
            "The author's name is shown as they wrote it; the game does not check it.".into()
        }
        NAME_NONE => "The author gave no name.".into(),
        _ => "The author's name is not shown: it has characters that could disguise text.".into(),
    }
}

fn name_line_ja(d: &Description) -> String {
    match d.author {
        NAME_SHOWN => "作者の名前は作者が書いたままです。ゲームは確かめていません。".into(),
        NAME_NONE => "作者の名前はありません。".into(),
        _ => "作者の名前は表示しません：文を偽装できる文字を含んでいます。".into(),
    }
}

/// The dry run (pure; [`ext_dry_run`] frames it): `effects::run`, nothing
/// else decides.
pub fn dry_run(a: &DryRunArgs) -> DryRun {
    let before = a.holding.stock_at(a.now_ts);
    let mut out = DryRun {
        ok: false,
        error: 0,
        seq: a.seq,
        fields: a.fields.clone(),
        escrow: a.escrow,
        holding_delta: [0; RESOURCES],
        escrow_delta: [0; RESOURCES],
        locked: [0; RESOURCES],
        stock_after: before,
        en: Vec::new(),
        ja: Vec::new(),
    };
    let inst = Instance {
        seq: a.seq,
        fields: a.fields.clone(),
        escrow: a.escrow,
        head: NO_STEP,
    };
    let run = Body::decode(&a.body)
        .and_then(|b| effects::run(&b, a.entry, &a.args, a.now_ts, &inst, &a.holding));
    match run {
        Ok(o) => {
            out.ok = true;
            out.seq = o.instance.seq;
            out.fields = o.instance.fields;
            out.escrow = o.instance.escrow;
            out.holding_delta = o.holding_delta;
            out.escrow_delta = o.escrow_delta;
            out.locked = o.locked;
            out.stock_after = o.holding.stock_at(a.now_ts);
            out.en.push("This action would succeed:".into());
            out.ja.push("この動作は成功します：".into());
            for r in 0..RESOURCES {
                let (en, ja) = res(r as u8);
                let (h, e) = (out.holding_delta[r], out.escrow_delta[r]);
                if h != 0 {
                    out.en.push(format!("  your holding: {} {en}", signed(h)));
                    out.ja.push(format!("  拠点：{ja} {}", signed(h)));
                }
                if e != 0 {
                    out.en
                        .push(format!("  your escrow here: {} {en}", signed(e)));
                    out.ja.push(format!("  ここでの預かり：{ja} {}", signed(e)));
                }
            }
            for (i, (b, n)) in a.fields.iter().zip(&out.fields).enumerate() {
                if b != n {
                    out.en.push(format!("  your number n{i}: {b} -> {n}"));
                    out.ja.push(format!("  あなたの数 n{i}：{b} → {n}"));
                }
            }
        }
        Err(e) => {
            out.error = error_code(e);
            let (en, ja) = error_text(e);
            out.en.push(format!(
                "This action would be refused: {en} Nothing would change."
            ));
            out.ja
                .push(format!("この動作は拒否されます：{ja}何も変わりません。"));
        }
    }
    out
}

fn signed(m: i64) -> String {
    if m > 0 {
        format!("+{}", units(m))
    } else {
        units(m)
    }
}

// ------------------------------------------------------------------ exports

fn framed<T: BorshSerialize>(v: &T) -> Answer {
    match borsh::to_vec(v) {
        Ok(b) => Answer::ok(b),
        Err(_) => Answer {
            status: BAD_INPUT,
            payload: b"encode".to_vec(),
        },
    }
}

fn take<T: BorshDeserialize>(b: &[u8], what: &str) -> Result<T, Answer> {
    T::try_from_slice(b).map_err(|_| Answer {
        status: BAD_INPUT,
        payload: format!("input: {what}").into_bytes(),
    })
}

pub mod api {
    //! The bodies of the preview exports (input bytes → [`Answer`]).
    use super::*;

    pub fn ext_preview_version(_: &[u8]) -> Answer {
        framed(&PREVIEW_VERSION)
    }

    pub fn ext_describe(b: &[u8]) -> Answer {
        match take::<DescribeArgs>(b, "DescribeArgs") {
            Ok(a) => framed(&describe(&a)),
            Err(e) => e,
        }
    }

    pub fn ext_dry_run(b: &[u8]) -> Answer {
        match take::<DryRunArgs>(b, "DryRunArgs") {
            Ok(a) => framed(&dry_run(&a)),
            Err(e) => e,
        }
    }
}

/// The preview's exports, for the loader test.
pub const PREVIEW_EXPORTS: &[&str] = &["ext_preview_version", "ext_describe", "ext_dry_run"];

macro_rules! preview_exports {
    ($($name:ident),*) => {
        $(
            #[doc = concat!("C-ABI export of [`api::", stringify!($name), "`] (frame protocol).")]
            ///
            /// # Safety
            /// `ptr..ptr+len` must be readable (or `len == 0`).
            #[cfg_attr(target_arch = "wasm32", no_mangle)]
            pub unsafe extern "C" fn $name(ptr: *const u8, len: usize) -> *mut u8 {
                // SAFETY: forwarded from the caller.
                unsafe { crate::run(ptr, len, api::$name) }
            }
        )*
    };
}

preview_exports!(ext_preview_version, ext_describe, ext_dry_run);
