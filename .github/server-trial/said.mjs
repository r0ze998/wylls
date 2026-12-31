const at = (f) => process.argv[process.argv.indexOf(f) + 1];
console.log(`GOT --rpc ${at('--rpc') === process.env.WYLLS_RPC_PRIMARY && /^https:/.test(at('--rpc'))}`);
setInterval(() => {}, 1e6);
