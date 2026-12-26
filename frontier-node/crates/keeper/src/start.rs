//! keeper-silent: a start waits for what it needs, and says so.
//!
//! The process ended when its node or drand did not answer, and whoever
//! starts it again gives up after five quick ends (World 4's supervisor, the
//! systemd unit): a service away for a minute, or a network that is slower
//! than the keeper after a restart of the machine, stopped the world for good.

use std::future::Future;
use std::time::Duration;

use crate::{clock, health};

/// This long after a question without an answer it is asked again.
const AGAIN: Duration = Duration::from_secs(10);
/// ... and in the first tries of a local world, whose services start beside
/// the keeper.
const AT_ONCE: Duration = Duration::from_millis(250);

/// Why a start has no answer.
pub enum NotYet {
    /// It refuses: asking again does not help.
    Refused(String),
    /// Nothing came back, or "later".
    Later(String),
}

/// What `what` answers to `ask`, however long that takes. A refusal ends it.
/// The first `quick` tries come at once and say nothing.
pub async fn answer_of<T, F>(
    what: &str,
    quick: u32,
    mut say: impl FnMut(String),
    mut ask: impl FnMut() -> F,
) -> Result<T, String>
where
    F: Future<Output = Result<T, NotYet>>,
{
    for _ in 0..quick {
        if let Ok(t) = ask().await {
            return Ok(t);
        }
        tokio::time::sleep(AT_ONCE).await;
    }
    let began = clock::now();
    let mut said: Option<clock::Instant> = None;
    loop {
        let e = match ask().await {
            Ok(t) => {
                if said.is_some() {
                    let secs = began.elapsed().as_secs();
                    say(format!("{what} answers, after {secs} s"));
                }
                return Ok(t);
            }
            Err(NotYet::Refused(e)) => return Err(e),
            Err(NotYet::Later(e)) => e,
        };
        if said.is_none_or(|at| at.elapsed() >= health::WARN_EVERY) {
            let secs = began.elapsed().as_secs();
            say(format!(
                "WARNING: the keeper waits for {what} before it starts. For {secs} s: {e}"
            ));
            said = Some(clock::now());
        }
        tokio::time::sleep(AGAIN).await;
    }
}
