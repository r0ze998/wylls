//! Raw SIMD-0388 BLS12-381 syscalls (signatures as in Agave 4.x; declared
//! here because the pinned `solana-define-syscall` predates the 5-argument
//! `sol_curve_pairing_map`). Ported from SP-V2 unchanged. On the host every
//! call fails (returns non-zero), except explicitly opted-in unit tests using
//! the real native SIMD-0388 implementation. Non-test host code stays closed.
//! `public-proof-tests` selects only that arithmetic, never a gameplay gate.

#[path = "pairing_contract.rs"]
mod pairing_contract;

#[cfg(all(target_os = "solana", not(target_feature = "static-syscalls")))]
extern "C" {
    fn sol_curve_group_op(
        curve: u64,
        op: u64,
        left: *const u8,
        right: *const u8,
        result: *mut u8,
    ) -> u64;
    fn sol_curve_decompress(curve: u64, point: *const u8, result: *mut u8) -> u64;
    fn sol_curve_pairing_map(
        curve: u64,
        n: u64,
        g1: *const u8,
        g2: *const u8,
        result: *mut u8,
    ) -> u64;
}

// SBPF v3+ uses static syscalls (SIMD-0178): direct call to the murmur3-32 hash
// of the syscall name (same formula as solana-define-syscall::define_syscall!).
#[cfg(all(target_os = "solana", target_feature = "static-syscalls"))]
const fn murmur3_32(buf: &[u8], seed: u32) -> u32 {
    const fn pre_mix(b: [u8; 4]) -> u32 {
        u32::from_le_bytes(b)
            .wrapping_mul(0xcc9e2d51)
            .rotate_left(15)
            .wrapping_mul(0x1b873593)
    }
    let mut hash = seed;
    let mut i = 0;
    while i < buf.len() / 4 {
        let b = [buf[i * 4], buf[i * 4 + 1], buf[i * 4 + 2], buf[i * 4 + 3]];
        hash ^= pre_mix(b);
        hash = hash.rotate_left(13);
        hash = hash.wrapping_mul(5).wrapping_add(0xe6546b64);
        i += 1;
    }
    match buf.len() % 4 {
        0 => {}
        1 => hash ^= pre_mix([buf[i * 4], 0, 0, 0]),
        2 => hash ^= pre_mix([buf[i * 4], buf[i * 4 + 1], 0, 0]),
        3 => hash ^= pre_mix([buf[i * 4], buf[i * 4 + 1], buf[i * 4 + 2], 0]),
        _ => {}
    }
    hash ^= buf.len() as u32;
    hash ^= hash.wrapping_shr(16);
    hash = hash.wrapping_mul(0x85ebca6b);
    hash ^= hash.wrapping_shr(13);
    hash = hash.wrapping_mul(0xc2b2ae35);
    hash ^= hash.wrapping_shr(16);
    hash
}

#[cfg(all(target_os = "solana", target_feature = "static-syscalls"))]
#[inline]
unsafe fn sol_curve_group_op(
    curve: u64,
    op: u64,
    left: *const u8,
    right: *const u8,
    result: *mut u8,
) -> u64 {
    #[repr(usize)]
    enum Syscall {
        Code = murmur3_32(b"sol_curve_group_op", 0) as usize,
    }
    let syscall: extern "C" fn(u64, u64, *const u8, *const u8, *mut u8) -> u64 =
        core::mem::transmute(Syscall::Code);
    syscall(curve, op, left, right, result)
}

#[cfg(all(target_os = "solana", target_feature = "static-syscalls"))]
#[inline]
unsafe fn sol_curve_decompress(curve: u64, point: *const u8, result: *mut u8) -> u64 {
    #[repr(usize)]
    enum Syscall {
        Code = murmur3_32(b"sol_curve_decompress", 0) as usize,
    }
    let syscall: extern "C" fn(u64, *const u8, *mut u8) -> u64 =
        core::mem::transmute(Syscall::Code);
    syscall(curve, point, result)
}

#[cfg(all(target_os = "solana", target_feature = "static-syscalls"))]
#[inline]
unsafe fn sol_curve_pairing_map(
    curve: u64,
    n: u64,
    g1: *const u8,
    g2: *const u8,
    result: *mut u8,
) -> u64 {
    #[repr(usize)]
    enum Syscall {
        Code = murmur3_32(b"sol_curve_pairing_map", 0) as usize,
    }
    let syscall: extern "C" fn(u64, u64, *const u8, *const u8, *mut u8) -> u64 =
        core::mem::transmute(Syscall::Code);
    syscall(curve, n, g1, g2, result)
}

pub const BLS12_381_BE: u64 = 4 | 0x80;
pub const BLS12_381_G1_BE: u64 = 5 | 0x80;
pub const BLS12_381_G2_BE: u64 = 6 | 0x80;
pub const GROUP_OP_ADD: u64 = 0;
pub const GROUP_OP_MUL: u64 = 2;

/// Read-only configuration evidence for the public-proof feature. This is
/// the exact adapter-selection predicate below, not a runtime override.
/// A linked host library has no `cfg(test)` and reports `false` even when
/// its caller is an integration test with `public-proof-tests` enabled.
#[cfg(feature = "public-proof-tests")]
pub const PUBLIC_PROOF_TEST_ADAPTER_SELECTED: bool = cfg!(all(
    test,
    any(
        feature = "native-crypto-tests",
        feature = "public-proof-tests"
    ),
    not(target_os = "solana")
));

#[cfg(all(
    not(target_os = "solana"),
    not(all(
        test,
        any(feature = "native-crypto-tests", feature = "public-proof-tests"),
        not(target_os = "solana")
    ))
))]
unsafe fn sol_curve_group_op(_: u64, _: u64, _: *const u8, _: *const u8, _: *mut u8) -> u64 {
    1
}
#[cfg(all(
    not(target_os = "solana"),
    not(all(
        test,
        any(feature = "native-crypto-tests", feature = "public-proof-tests"),
        not(target_os = "solana")
    ))
))]
unsafe fn sol_curve_decompress(_: u64, _: *const u8, _: *mut u8) -> u64 {
    1
}
#[cfg(all(
    not(target_os = "solana"),
    not(all(
        test,
        any(feature = "native-crypto-tests", feature = "public-proof-tests"),
        not(target_os = "solana")
    ))
))]
unsafe fn sol_curve_pairing_map(_: u64, _: u64, _: *const u8, _: *const u8, _: *mut u8) -> u64 {
    1
}

/// Why a syscall refused its input.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SysError {
    /// A group operation refused its operands.
    Syscall,
    /// Not a point (or not in the subgroup where the syscall checks it).
    BadPoint,
}

/// G1 addition of two uncompressed big-endian (Zcash) points: on-curve
/// checked, subgroup unchecked (SIMD-0388).
#[cfg(not(all(
    test,
    any(feature = "native-crypto-tests", feature = "public-proof-tests"),
    not(target_os = "solana")
)))]
pub fn bls_g1_add(a: &[u8; 96], b: &[u8; 96]) -> Result<[u8; 96], SysError> {
    let mut out = [0u8; 96];
    // SAFETY: both inputs are 96-B buffers and `out` has room for 96 B, the
    // sizes the syscall reads and writes for a G1 group operation.
    let rc = unsafe {
        sol_curve_group_op(
            BLS12_381_G1_BE,
            GROUP_OP_ADD,
            a.as_ptr(),
            b.as_ptr(),
            out.as_mut_ptr(),
        )
    };
    if rc != 0 {
        return Err(SysError::Syscall);
    }
    Ok(out)
}

/// G1 decompression (48-B Zcash big-endian), subgroup checked.
#[cfg(not(all(
    test,
    any(feature = "native-crypto-tests", feature = "public-proof-tests"),
    not(target_os = "solana")
)))]
pub fn bls_g1_decompress(c: &[u8; 48]) -> Result<[u8; 96], SysError> {
    let mut out = [0u8; 96];
    // SAFETY: 48-B input, 96-B output, as the syscall expects for G1.
    let rc = unsafe { sol_curve_decompress(BLS12_381_G1_BE, c.as_ptr(), out.as_mut_ptr()) };
    if rc != 0 {
        return Err(SysError::BadPoint);
    }
    Ok(out)
}

/// G2 decompression (96-B Zcash big-endian), subgroup checked; `None` if
/// the bytes are not a G2 point.
#[cfg(not(all(
    test,
    any(feature = "native-crypto-tests", feature = "public-proof-tests"),
    not(target_os = "solana")
)))]
pub fn bls_g2_decompress(c: &[u8; 96]) -> Option<[u8; 192]> {
    let mut out = [0u8; 192];
    // SAFETY: 96-B input, 192-B output, as the syscall expects for G2.
    let rc = unsafe { sol_curve_decompress(BLS12_381_G2_BE, c.as_ptr(), out.as_mut_ptr()) };
    if rc != 0 {
        return None;
    }
    Some(out)
}

/// `scalar` (32-B big-endian, below r) times the G2 point `p`.
#[cfg(not(all(
    test,
    any(feature = "native-crypto-tests", feature = "public-proof-tests"),
    not(target_os = "solana")
)))]
pub fn bls_g2_mul(scalar: &[u8; 32], p: &[u8; 192]) -> Option<[u8; 192]> {
    let mut out = [0u8; 192];
    // SAFETY: 32-B scalar, 192-B point, 192-B output (G2 multiplication).
    let rc = unsafe {
        sol_curve_group_op(
            BLS12_381_G2_BE,
            GROUP_OP_MUL,
            scalar.as_ptr(),
            p.as_ptr(),
            out.as_mut_ptr(),
        )
    };
    if rc != 0 {
        return None;
    }
    Some(out)
}

/// Product of `n` pairings; the points are fully validated by the syscall
/// (on curve, prime-order subgroup). `g1` holds `n` × 96 B, `g2` `n` ×
/// 192 B; the result is the 576-B big-endian Gt element.
#[cfg(not(all(
    test,
    any(feature = "native-crypto-tests", feature = "public-proof-tests"),
    not(target_os = "solana")
)))]
pub fn bls_pairing(g1: &[u8], g2: &[u8], n: u64, out: &mut [u8; 576]) -> Result<(), SysError> {
    pairing_contract::input_lengths(n, g1.len(), g2.len()).ok_or(SysError::BadPoint)?;
    // Publish output only after success, matching the native adapter. A
    // rejected request or failing syscall leaves the caller's buffer intact.
    let mut result = [0; 576];
    // SAFETY: the lengths were checked above for `n` pairs; `out` is 576 B.
    let rc = unsafe {
        sol_curve_pairing_map(
            BLS12_381_BE,
            n,
            g1.as_ptr(),
            g2.as_ptr(),
            result.as_mut_ptr(),
        )
    };
    if rc != 0 {
        return Err(SysError::BadPoint);
    }
    *out = result;
    Ok(())
}

#[cfg(all(test, not(feature = "native-crypto-tests")))]
mod tests {
    use super::*;

    #[cfg(not(feature = "native-crypto-tests"))]
    #[test]
    fn host_stubs_fail_closed() {
        assert!(bls_g1_decompress(&[0; 48]).is_err());
        assert!(bls_g2_decompress(&[0; 96]).is_none());
        assert!(bls_g1_add(&[0; 96], &[0; 96]).is_err());
        assert!(bls_g2_mul(&[0; 32], &[0; 192]).is_none());
        let mut o = [0u8; 576];
        assert!(bls_pairing(&[0; 96], &[0; 192], 1, &mut o).is_err());
        assert!(bls_pairing(&[0; 95], &[0; 192], 1, &mut o).is_err());
    }
}

#[cfg(all(
    test,
    any(feature = "native-crypto-tests", feature = "public-proof-tests"),
    not(target_os = "solana")
))]
#[path = "native_tests.rs"]
mod native;
#[cfg(all(
    test,
    any(feature = "native-crypto-tests", feature = "public-proof-tests"),
    not(target_os = "solana")
))]
pub use native::*;
