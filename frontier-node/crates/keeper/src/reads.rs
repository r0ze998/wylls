//! Reads that are made again when they fail (keeper-pace, keeper-marches).
//!
//! The RPC client repeats a call the node was too busy for, not one answered
//! with an error or cut off. A duty that gave up at the first of those ended
//! the whole pass, and with it the anchors or the reveals the pass was about
//! to send.

use std::future::Future;
use std::time::Duration;

use fclient::ports::{Account, ChainPort, PortResult};
use solana_address::Address;

/// How often a read is tried in one go.
pub(crate) const READ_TRIES: u32 = 3;
/// A read that took this long is not tried again: the reveals of the same
/// pass wait behind it.
pub(crate) const READ_HUNG: Duration = Duration::from_secs(15);

/// What `read` answers, asked again while it fails ([`READ_TRIES`],
/// [`READ_HUNG`]). Only for calls that change nothing.
pub(crate) async fn again<T, F, R>(mut read: F) -> PortResult<T>
where
    F: FnMut() -> R,
    R: Future<Output = PortResult<T>>,
{
    let mut tries = 1;
    loop {
        let began = crate::clock::now();
        match read().await {
            Err(_) if tries < READ_TRIES && began.elapsed() < READ_HUNG => tries += 1,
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
