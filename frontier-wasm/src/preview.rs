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
    /// when refused). A holding the game could not have (`BadHolding`,
    /// `Holding::check_consistent`) is never settled: then this is its
    /// stores' values as given.
    pub stock_after: [i64; RESOURCES],
    pub en: Vec<String>,
    pub ja: Vec<String>,
}

// ------------------------------------------------------------------ errors

/// Every `EffectError`, numbered from 1 in declaration order (0 = none).
pub const ERRORS: [EffectError; 21] = [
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
    EffectError::BadHolding,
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
        EffectError::BadHolding => 21,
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
        EffectError::BadHolding => (
            "The holding is broken: the game could not have made it.",
            "拠点の状態が壊れています：ゲームではありえない状態です。",
        ),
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
    // Arabic / Syriac prepended concatenation marks (Cf; they span the
    // digits after them).
    (0x0600, 0x0605),
    (0x061C, 0x061C),
    (0x06DD, 0x06DD),
    (0x070F, 0x070F),
    (0x0890, 0x0891),
    (0x08E2, 0x08E2),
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
    // Braille pattern blank: a So character that renders as nothing.
    (0x2800, 0x2800),
    (0x110BD, 0x110BD),
    (0x110CD, 0x110CD),
    // Egyptian hieroglyph format controls (Cf).
    (0x13430, 0x1343F),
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
/// Every nonspacing and enclosing mark (general category Mn and Me,
/// Unicode 15.1), so a run of marks is counted in any script (Thai tone
/// marks, Hebrew accents, Arabic harakat, ...), not only Latin's.
const COMBINING: &[(u32, u32)] = &[
    (0x0300, 0x036F),
    (0x0483, 0x0489),
    (0x0591, 0x05BD),
    (0x05BF, 0x05BF),
    (0x05C1, 0x05C2),
    (0x05C4, 0x05C5),
    (0x05C7, 0x05C7),
    (0x0610, 0x061A),
    (0x064B, 0x065F),
    (0x0670, 0x0670),
    (0x06D6, 0x06DC),
    (0x06DF, 0x06E4),
    (0x06E7, 0x06E8),
    (0x06EA, 0x06ED),
    (0x0711, 0x0711),
    (0x0730, 0x074A),
    (0x07A6, 0x07B0),
    (0x07EB, 0x07F3),
    (0x07FD, 0x07FD),
    (0x0816, 0x0819),
    (0x081B, 0x0823),
    (0x0825, 0x0827),
    (0x0829, 0x082D),
    (0x0859, 0x085B),
    (0x0898, 0x089F),
    (0x08CA, 0x08E1),
    (0x08E3, 0x0902),
    (0x093A, 0x093A),
    (0x093C, 0x093C),
    (0x0941, 0x0948),
    (0x094D, 0x094D),
    (0x0951, 0x0957),
    (0x0962, 0x0963),
    (0x0981, 0x0981),
    (0x09BC, 0x09BC),
    (0x09C1, 0x09C4),
    (0x09CD, 0x09CD),
    (0x09E2, 0x09E3),
    (0x09FE, 0x09FE),
    (0x0A01, 0x0A02),
    (0x0A3C, 0x0A3C),
    (0x0A41, 0x0A42),
    (0x0A47, 0x0A48),
    (0x0A4B, 0x0A4D),
    (0x0A51, 0x0A51),
    (0x0A70, 0x0A71),
    (0x0A75, 0x0A75),
    (0x0A81, 0x0A82),
    (0x0ABC, 0x0ABC),
    (0x0AC1, 0x0AC5),
    (0x0AC7, 0x0AC8),
    (0x0ACD, 0x0ACD),
    (0x0AE2, 0x0AE3),
    (0x0AFA, 0x0AFF),
    (0x0B01, 0x0B01),
    (0x0B3C, 0x0B3C),
    (0x0B3F, 0x0B3F),
    (0x0B41, 0x0B44),
    (0x0B4D, 0x0B4D),
    (0x0B55, 0x0B56),
    (0x0B62, 0x0B63),
    (0x0B82, 0x0B82),
    (0x0BC0, 0x0BC0),
    (0x0BCD, 0x0BCD),
    (0x0C00, 0x0C00),
    (0x0C04, 0x0C04),
    (0x0C3C, 0x0C3C),
    (0x0C3E, 0x0C40),
    (0x0C46, 0x0C48),
    (0x0C4A, 0x0C4D),
    (0x0C55, 0x0C56),
    (0x0C62, 0x0C63),
    (0x0C81, 0x0C81),
    (0x0CBC, 0x0CBC),
    (0x0CBF, 0x0CBF),
    (0x0CC6, 0x0CC6),
    (0x0CCC, 0x0CCD),
    (0x0CE2, 0x0CE3),
    (0x0D00, 0x0D01),
    (0x0D3B, 0x0D3C),
    (0x0D41, 0x0D44),
    (0x0D4D, 0x0D4D),
    (0x0D62, 0x0D63),
    (0x0D81, 0x0D81),
    (0x0DCA, 0x0DCA),
    (0x0DD2, 0x0DD4),
    (0x0DD6, 0x0DD6),
    (0x0E31, 0x0E31),
    (0x0E34, 0x0E3A),
    (0x0E47, 0x0E4E),
    (0x0EB1, 0x0EB1),
    (0x0EB4, 0x0EBC),
    (0x0EC8, 0x0ECE),
    (0x0F18, 0x0F19),
    (0x0F35, 0x0F35),
    (0x0F37, 0x0F37),
    (0x0F39, 0x0F39),
    (0x0F71, 0x0F7E),
    (0x0F80, 0x0F84),
    (0x0F86, 0x0F87),
    (0x0F8D, 0x0F97),
    (0x0F99, 0x0FBC),
    (0x0FC6, 0x0FC6),
    (0x102D, 0x1030),
    (0x1032, 0x1037),
    (0x1039, 0x103A),
    (0x103D, 0x103E),
    (0x1058, 0x1059),
    (0x105E, 0x1060),
    (0x1071, 0x1074),
    (0x1082, 0x1082),
    (0x1085, 0x1086),
    (0x108D, 0x108D),
    (0x109D, 0x109D),
    (0x135D, 0x135F),
    (0x1712, 0x1714),
    (0x1732, 0x1733),
    (0x1752, 0x1753),
    (0x1772, 0x1773),
    (0x17B4, 0x17B5),
    (0x17B7, 0x17BD),
    (0x17C6, 0x17C6),
    (0x17C9, 0x17D3),
    (0x17DD, 0x17DD),
    (0x180B, 0x180D),
    (0x180F, 0x180F),
    (0x1885, 0x1886),
    (0x18A9, 0x18A9),
    (0x1920, 0x1922),
    (0x1927, 0x1928),
    (0x1932, 0x1932),
    (0x1939, 0x193B),
    (0x1A17, 0x1A18),
    (0x1A1B, 0x1A1B),
    (0x1A56, 0x1A56),
    (0x1A58, 0x1A5E),
    (0x1A60, 0x1A60),
    (0x1A62, 0x1A62),
    (0x1A65, 0x1A6C),
    (0x1A73, 0x1A7C),
    (0x1A7F, 0x1A7F),
    (0x1AB0, 0x1ACE),
    (0x1B00, 0x1B03),
    (0x1B34, 0x1B34),
    (0x1B36, 0x1B3A),
    (0x1B3C, 0x1B3C),
    (0x1B42, 0x1B42),
    (0x1B6B, 0x1B73),
    (0x1B80, 0x1B81),
    (0x1BA2, 0x1BA5),
    (0x1BA8, 0x1BA9),
    (0x1BAB, 0x1BAD),
    (0x1BE6, 0x1BE6),
    (0x1BE8, 0x1BE9),
    (0x1BED, 0x1BED),
    (0x1BEF, 0x1BF1),
    (0x1C2C, 0x1C33),
    (0x1C36, 0x1C37),
    (0x1CD0, 0x1CD2),
    (0x1CD4, 0x1CE0),
    (0x1CE2, 0x1CE8),
    (0x1CED, 0x1CED),
    (0x1CF4, 0x1CF4),
    (0x1CF8, 0x1CF9),
    (0x1DC0, 0x1DFF),
    (0x20D0, 0x20F0),
    (0x2CEF, 0x2CF1),
    (0x2D7F, 0x2D7F),
    (0x2DE0, 0x2DFF),
    (0x302A, 0x302D),
    (0x3099, 0x309A),
    (0xA66F, 0xA672),
    (0xA674, 0xA67D),
    (0xA69E, 0xA69F),
    (0xA6F0, 0xA6F1),
    (0xA802, 0xA802),
    (0xA806, 0xA806),
    (0xA80B, 0xA80B),
    (0xA825, 0xA826),
    (0xA82C, 0xA82C),
    (0xA8C4, 0xA8C5),
    (0xA8E0, 0xA8F1),
    (0xA8FF, 0xA8FF),
    (0xA926, 0xA92D),
    (0xA947, 0xA951),
    (0xA980, 0xA982),
    (0xA9B3, 0xA9B3),
    (0xA9B6, 0xA9B9),
    (0xA9BC, 0xA9BD),
    (0xA9E5, 0xA9E5),
    (0xAA29, 0xAA2E),
    (0xAA31, 0xAA32),
    (0xAA35, 0xAA36),
    (0xAA43, 0xAA43),
    (0xAA4C, 0xAA4C),
    (0xAA7C, 0xAA7C),
    (0xAAB0, 0xAAB0),
    (0xAAB2, 0xAAB4),
    (0xAAB7, 0xAAB8),
    (0xAABE, 0xAABF),
    (0xAAC1, 0xAAC1),
    (0xAAEC, 0xAAED),
    (0xAAF6, 0xAAF6),
    (0xABE5, 0xABE5),
    (0xABE8, 0xABE8),
    (0xABED, 0xABED),
    (0xFB1E, 0xFB1E),
    (0xFE00, 0xFE0F),
    (0xFE20, 0xFE2F),
    (0x101FD, 0x101FD),
    (0x102E0, 0x102E0),
    (0x10376, 0x1037A),
    (0x10A01, 0x10A03),
    (0x10A05, 0x10A06),
    (0x10A0C, 0x10A0F),
    (0x10A38, 0x10A3A),
    (0x10A3F, 0x10A3F),
    (0x10AE5, 0x10AE6),
    (0x10D24, 0x10D27),
    (0x10EAB, 0x10EAC),
    (0x10EFD, 0x10EFF),
    (0x10F46, 0x10F50),
    (0x10F82, 0x10F85),
    (0x11001, 0x11001),
    (0x11038, 0x11046),
    (0x11070, 0x11070),
    (0x11073, 0x11074),
    (0x1107F, 0x11081),
    (0x110B3, 0x110B6),
    (0x110B9, 0x110BA),
    (0x110C2, 0x110C2),
    (0x11100, 0x11102),
    (0x11127, 0x1112B),
    (0x1112D, 0x11134),
    (0x11173, 0x11173),
    (0x11180, 0x11181),
    (0x111B6, 0x111BE),
    (0x111C9, 0x111CC),
    (0x111CF, 0x111CF),
    (0x1122F, 0x11231),
    (0x11234, 0x11234),
    (0x11236, 0x11237),
    (0x1123E, 0x1123E),
    (0x11241, 0x11241),
    (0x112DF, 0x112DF),
    (0x112E3, 0x112EA),
    (0x11300, 0x11301),
    (0x1133B, 0x1133C),
    (0x11340, 0x11340),
    (0x11366, 0x1136C),
    (0x11370, 0x11374),
    (0x11438, 0x1143F),
    (0x11442, 0x11444),
    (0x11446, 0x11446),
    (0x1145E, 0x1145E),
    (0x114B3, 0x114B8),
    (0x114BA, 0x114BA),
    (0x114BF, 0x114C0),
    (0x114C2, 0x114C3),
    (0x115B2, 0x115B5),
    (0x115BC, 0x115BD),
    (0x115BF, 0x115C0),
    (0x115DC, 0x115DD),
    (0x11633, 0x1163A),
    (0x1163D, 0x1163D),
    (0x1163F, 0x11640),
    (0x116AB, 0x116AB),
    (0x116AD, 0x116AD),
    (0x116B0, 0x116B5),
    (0x116B7, 0x116B7),
    (0x1171D, 0x1171F),
    (0x11722, 0x11725),
    (0x11727, 0x1172B),
    (0x1182F, 0x11837),
    (0x11839, 0x1183A),
    (0x1193B, 0x1193C),
    (0x1193E, 0x1193E),
    (0x11943, 0x11943),
    (0x119D4, 0x119D7),
    (0x119DA, 0x119DB),
    (0x119E0, 0x119E0),
    (0x11A01, 0x11A0A),
    (0x11A33, 0x11A38),
    (0x11A3B, 0x11A3E),
    (0x11A47, 0x11A47),
    (0x11A51, 0x11A56),
    (0x11A59, 0x11A5B),
    (0x11A8A, 0x11A96),
    (0x11A98, 0x11A99),
    (0x11C30, 0x11C36),
    (0x11C38, 0x11C3D),
    (0x11C3F, 0x11C3F),
    (0x11C92, 0x11CA7),
    (0x11CAA, 0x11CB0),
    (0x11CB2, 0x11CB3),
    (0x11CB5, 0x11CB6),
    (0x11D31, 0x11D36),
    (0x11D3A, 0x11D3A),
    (0x11D3C, 0x11D3D),
    (0x11D3F, 0x11D45),
    (0x11D47, 0x11D47),
    (0x11D90, 0x11D91),
    (0x11D95, 0x11D95),
    (0x11D97, 0x11D97),
    (0x11EF3, 0x11EF4),
    (0x11F00, 0x11F01),
    (0x11F36, 0x11F3A),
    (0x11F40, 0x11F40),
    (0x11F42, 0x11F42),
    (0x13440, 0x13440),
    (0x13447, 0x13455),
    (0x16AF0, 0x16AF4),
    (0x16B30, 0x16B36),
    (0x16F4F, 0x16F4F),
    (0x16F8F, 0x16F92),
    (0x16FE4, 0x16FE4),
    (0x1BC9D, 0x1BC9E),
    (0x1CF00, 0x1CF2D),
    (0x1CF30, 0x1CF46),
    (0x1D167, 0x1D169),
    (0x1D17B, 0x1D182),
    (0x1D185, 0x1D18B),
    (0x1D1AA, 0x1D1AD),
    (0x1D242, 0x1D244),
    (0x1DA00, 0x1DA36),
    (0x1DA3B, 0x1DA6C),
    (0x1DA75, 0x1DA75),
    (0x1DA84, 0x1DA84),
    (0x1DA9B, 0x1DA9F),
    (0x1DAA1, 0x1DAAF),
    (0x1E000, 0x1E006),
    (0x1E008, 0x1E018),
    (0x1E01B, 0x1E021),
    (0x1E023, 0x1E024),
    (0x1E026, 0x1E02A),
    (0x1E08F, 0x1E08F),
    (0x1E130, 0x1E136),
    (0x1E2AE, 0x1E2AE),
    (0x1E2EC, 0x1E2EF),
    (0x1E4EC, 0x1E4EF),
    (0x1E8D0, 0x1E8D6),
    (0x1E944, 0x1E94A),
    (0xE0100, 0xE01EF),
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
fn amount(o: &Operand, r: u8, lock: bool) -> (String, String) {
    let (en, ja) = res(r);
    match *o {
        Operand::Const(v) => (format!("{} {en}", units(v)), format!("{ja} {}", units(v))),
        Operand::Escrow(e) if e == r && !lock => (
            format!("all your {en} escrow here"),
            format!("ここでの{ja}の預かり全部"),
        ),
        // `Lock(r, Escrow(r))` takes as much again from the holding: the
        // escrow doubles, it is not "all of it".
        Operand::Escrow(e) if e == r => (
            format!("as much {en} as your escrow here already holds"),
            format!("ここでの{ja}の預かりと同じ量の{ja}"),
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
            let (aen, aja) = amount(x, *r, true);
            (
                format!("locks {aen}: moves it from your holding into your escrow here (it stays yours)"),
                format!("{aja} を預ける：拠点からここでのあなたの預かりへ移します（あなたのものです）"),
            )
        }
        Op::Release(r, x) => {
            let (aen, aja) = amount(x, *r, false);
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
    // A page-supplied holding is only settled once it is one the game
    // could have (verify-pr363 F4): `effects::run` then refuses it with
    // `BadHolding` in its own order of checks.
    let before = before_stock(&a.holding, a.now_ts);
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

/// The stock shown before the call: settled at `now_ts` for a consistent
/// holding, the stores' values as given for a broken one.
fn before_stock(h: &Holding, now_ts: i64) -> [i64; RESOURCES] {
    if h.check_consistent().is_ok() {
        h.stock_at(now_ts)
    } else {
        core::array::from_fn(|r| h.stores[r].value)
    }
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
