//! Reads that are made again when they fail (keeper-pace, keeper-marches).
//!
//! The RPC client repeats a call the node was too busy for, not one answered
//! with an error or cut off. A duty that gave up at the first of those ended
//! the whole pass, and with it the anchors or the reveals the pass was about
//! to send.

use std::future::Future;
use std::time::Duration;

use fclient::ports::{Account, ChainPort, PortError, PortResult};
use solana_address::Address;

/// How often a read is tried in one go.
pub(crate) const READ_TRIES: u32 = 3;
/// A read that got no answer in this long is not tried again: the reveals of
/// the same pass wait behind it.
pub(crate) const READ_HUNG: Duration = Duration::from_secs(15);

/// What `read` answers, asked again while it fails ([`READ_TRIES`],
/// [`READ_HUNG`]). Only for calls that change nothing. (A call may wait 20 s
/// for its turn on a busy node. If an error is the answer then, the node does
/// not hang.)
pub(crate) async fn again<T, F, R>(mut read: F) -> PortResult<T>
where
    F: FnMut() -> R,
    R: Future<Output = PortResult<T>>,
{
    let mut tries = 1;
    loop {
        let began = crate::clock::now();
        match read().await {
            Err(e)
                if tries < READ_TRIES
                    && (matches!(e, PortError::Rpc { .. }) || began.elapsed() < READ_HUNG) =>
            {
                tries += 1
            }
            got => return got,
        }
    }
}

/// The accounts at `keys`, 100 a call, each call made [`again`] when it
/// fails.
pub(crate) async fn fetch<P: ChainPort>(
    port: &P,
    keys: &[Address],
) -> PortResult<Vec<Option<Account>>> {
    let mut found = Vec::with_capacity(keys.len());
    for part in keys.chunks(100) {
        found.extend(again(move || port.accounts(part, 0)).await?);
    }
    Ok(found)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    /// What comes of a read that takes `secs` and fails the first `fails`
    /// times with `why`, and how often it was made.
    async fn read(fails: u32, secs: u64, why: &PortError) -> (Option<u32>, u32) {
        let made = Cell::new(0);
        let got = again(|| async {
            made.set(made.get() + 1);
            tokio::time::sleep(Duration::from_secs(secs)).await;
            if made.get() <= fails {
                return Err(why.clone());
            }
            Ok(made.get())
        })
        .await;
        (got.ok(), made.get())
    }

    /// An answer that was cut off is no reason to end a pass whose anchors
    /// and reveals are still to be sent. A node that hangs is not asked
    /// again: they wait behind it.
    #[tokio::test(start_paused = true)]
    async fn fkc_marches_a_failed_read_is_made_again() {
        let cut_off = PortError::Io("cut off".into());
        assert_eq!(read(0, 1, &cut_off).await, (Some(1), 1));
        assert_eq!(read(2, 1, &cut_off).await, (Some(3), 3));
        assert_eq!(read(9, 1, &cut_off).await, (None, READ_TRIES));
        assert_eq!(read(9, 20, &cut_off).await, (None, 1));
        // (it waited for the pacer, and the node answered)
        let answer = PortError::Rpc {
            code: -32_603,
            message: "Internal error".into(),
        };
        assert_eq!(read(1, 20, &answer).await, (Some(2), 2));
        assert_eq!(read(9, 20, &answer).await, (None, READ_TRIES));
    }
}
