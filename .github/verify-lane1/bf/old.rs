//! The version World 4 runs now: it knows of neither.
use findex::Archive;
use keeper_core::journal::Journal;

pub fn observe(_: &mut Archive) {}

pub fn journal(_: &Journal) {}
