// F-D2 (fix-703-fd): FIXED signed order vectors for the arena relay tests — generated ONCE, offline, by a throwaway
// script (two ed25519 keys made for this file only and not kept). Tests only VERIFY these bytes (node:crypto verify with
// the PUBLIC key): no key is made, derived or used to sign at test time, so the tests stay in the key-free CI run.
// Each is a minimal legacy (one v0) Solana message: header [1,0,1], keys [signer, a program], a blockhash, one
// instruction; `transaction_b64` = [1 signature][message].
/** The General's play key (its relay's pinned wallet) and a rival's. */
export const GENERAL = "Huo2c3sYvHa3b3Y55qaiZGGL7UKCr8R9nTQpqSoRnJxJ", RIVAL = "3EUp9k8aDt6yLyrAT7MURxGRxR5dp8HdAimy6MvsCsrM";
/** Eight distinct orders signed by GENERAL (legacy messages). */
export const GENERAL_ORDERS = Object.freeze([
  "AVnDo2Brj2snW16o/wQTKwc0g4vU+1OFRh5Wg0vFxJbJYA68hSioG/x69ldl141SsFJ81qHN1+oWAHDq2M5yDw8BAAEC+0E8jY+SDWczIOtVAN0u5cc61GzYW+k/zfdnfqjQanMHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHB/rJPSW7hv+g6iunEspcGZzcTpJ0Qmyrmlft+/eUxY1xAQEAAQA=",
  "AQ6qMJr4LJbpaRiR4h2wO6Qswwk9c/qQTk4z2grw5rDxUMOSyFpXoAOONx2SvcaKC5BshhtF9/pf2pNHyQpryAABAAEC+0E8jY+SDWczIOtVAN0u5cc61GzYW+k/zfdnfqjQanMHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHB3KXz2/irlbDwSYNuHWVUcnXPhxBA3ooFwW884ROMvnDAQEAAQE=",
  "AY9f+nGP3gAaun4lIy/boSUQ6JSOT01C6+OtZ83g1dvPQJhAiDUshQN5h0yYP9wetNH9zufYAGLlL8NFhHgvBwABAAEC+0E8jY+SDWczIOtVAN0u5cc61GzYW+k/zfdnfqjQanMHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBz0pRwkYBoarMkkxqxKQa+tk8wXOqN8sP8CgVCq5QErGAQEAAQI=",
  "Aa15dEXBewCpDHie58B4MWVbiCdXejL/vecPAp+zaSGNPiKXkdeNxmCJOxsiPXM3gvs9Gc59H40cA1MErm8FAg0BAAEC+0E8jY+SDWczIOtVAN0u5cc61GzYW+k/zfdnfqjQanMHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHB/ARZ/WNiFHD/GnZJNvhpP4bPrwAWLW1yasjAHb/fipHAQEAAQM=",
  "AV+6oZG46MY/Qmx1fSyzYXVjK73zzi92IAMQ4m13TXPu/r3XstkLGfXuZWniI+B0RpnqMt6Ps6SlBHYS58mezwcBAAEC+0E8jY+SDWczIOtVAN0u5cc61GzYW+k/zfdnfqjQanMHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHB1zUUX5nEkKh+AUgItU2fw87q2c4IEJ2DdzJn2JwvOAOAQEAAQQ=",
  "AU0v5doHCkwGSX+Vp8Y7n7t6Lrebil9NUl/s5p+2X3DFbhG9+UhjoAEew8kzYigSYvHEDqZ84JW4SaZMNzqbbgMBAAEC+0E8jY+SDWczIOtVAN0u5cc61GzYW+k/zfdnfqjQanMHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHB9G5klUSOxwW/+O5v+cba5ZoNeQ1PR7m2GMHLsVjaXJ1AQEAAQU=",
  "AcYMNBQp9mNJ/gMTGF3haW60QcyZjMJGkxKQv/l+IsWVAELkTV+YFqUpTTYVskVDhNjHW20wu0WRbPilijnSIQ8BAAEC+0E8jY+SDWczIOtVAN0u5cc61GzYW+k/zfdnfqjQanMHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHB/BOt8Acd8iirLPZ9CvqDJE4IDr7gsshsqhq1AQqAMxBAQEAAQY=",
  "AeqvMvDwCG8RXgix/gR7FIOEk18o0dx2LY5HPKPEtO/7WpA+eEntQTqEblKrESMuHHMQ5Ypnr5JCcK9ZRZT/nwwBAAEC+0E8jY+SDWczIOtVAN0u5cc61GzYW+k/zfdnfqjQanMHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBw1v8BRaFYGQ4q5s8jj0fwOf9S+noaUdlWKzszvYznGRAQEAAQc=",
]);
/** A versioned (v0) message signed by GENERAL. */
export const GENERAL_V0 = "AYMNBPgxsxCRPZk7MlrDLWTa8yGISJE/F1XyP0f0j0WLBqulPAWBzFgKi75C7rLY3Q6dG6vY5NdTaOJTKzL9IweAAQABAvtBPI2Pkg1nMyDrVQDdLuXHOtRs2FvpP833Z36o0GpzBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc8Mma2FIOohaewEs33TyKLalXIPWcP4T3clMBvHM+p6wEBAAFkAA==";
/** RIVAL's own order (RIVAL is the first key and signer). */
export const RIVAL_OWN = "AZKN07KpWHHqkh7vHKljlbjfGh4U42OxzEfwneMnYfS1d/K1qLh1gALdXG7wciV/fikFh1h3ftgYDzsf9lsfWwABAAECIStfYIho/he/eXjwdERS0spcCjjLwaugQGLqCE1c8K4HBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBx6uvWwmr11irWsX9SNLIRmogtBdBmpXqtgXypv3udi7AQEAAUg=";
/** GENERAL named as first key, but the signature is RIVAL's (a forgery). */
export const FORGED_AS_GENERAL = "AcD8dtlR/Z7SuJYuBw8ZYAUHV8PmDrsHvS/z40cUGpBzxuF1AuKToVQPzzlSwMNyGqHmVLpltT806M3/wM1b/AsBAAEC+0E8jY+SDWczIOtVAN0u5cc61GzYW+k/zfdnfqjQanMHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHB5TRX2nHHPAnQDksCBGPeSSdNkjBIeTmoXgJifKNtFuNAQEAASw=";
/** GENERAL named as first key, the signature all zeros (an unsigned order). */
export const UNSIGNED_AS_GENERAL = "AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAEC+0E8jY+SDWczIOtVAN0u5cc61GzYW+k/zfdnfqjQanMHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHB6d6xNptu4af7YlAfvQaQQEfUj+2hvVm+GKKwHwSHvlfAQEAARA=";
/** A submit body around a transaction (the shape every relay submit route carries). */
export const submitBody = tx => ({ schema: "arena-test-order", transaction_b64: tx });
