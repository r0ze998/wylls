#!/usr/bin/env python3
"""world4-dryrun: a LOOPBACK world-4 operator profile from world 3's devnet profile (TEST only).

    make-local-profile.py <repo> <out.json> <program-id> <authority-pubkey> <port>

cluster "localnet", rpcUrl http://127.0.0.1:<port>, no allowed public hosts, season id 4, preset
S1_DEVNET_TERRITORY_FAST; world 3's expected .so pins are dropped (the local .so is the world-4 build). The ids are
TEST addresses made for the run; no key material is read or written here.
"""
import json, os, sys

repo, out, pid, auth, port = sys.argv[1:6]
p = json.load(open(os.path.join(repo, "scripts/devnet/devnet-new-world-profile.json")))
p["note"] = ("LOCAL dry run of world 4 (world4-dryrun): world 3's profile with preset S1_DEVNET_TERRITORY_FAST, "
             "season id 4, a LOOPBACK frontier-localnet and TEST keys made for this run only. Never a devnet profile.")
p["cluster"] = "localnet"
p["rpcUrl"] = f"http://127.0.0.1:{int(port)}"
p["allowedRpcHosts"] = []
p["programId"] = pid
p["upgradeAuthority"] = auth
p["season"]["preset"] = "S1_DEVNET_TERRITORY_FAST"
p["operator"]["seasonId"] = 4
p["operator"].pop("seasonAddress", None)
p["operator"]["note"] = "world4-dryrun local create"
for k in ("expectedSha256", "expectedProgramHash", "expectedSoLen", "expectedFixture", "expectedWhy"):
    p["program"].pop(k, None)
json.dump(p, open(out, "w"), indent=2)
print(out)
