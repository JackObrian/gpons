# PON / LAUNCH

A local token launch interface for the verified `PonsLaunchFactory` on
Robinhood Chain mainnet:

`0xA5aAb3F0c6EeadF30Ef1D3Eb997108E976351feB`

Created by [@JackObrian7](https://x.com/JackObrian7).

Source repository: [JackObrian/gpons](https://github.com/JackObrian/gpons)

## Run locally

Double-click `start.bat`, or run:

```bash
npm install
npm run dev
```

Then open `http://localhost:3000`.

## Features

- Connect an EVM wallet and add or switch to Robinhood Chain (Chain ID 4663)
- Upload a token logo and metadata JSON to IPFS with a Pinata JWT
- Read the live factory fee, DEX configuration, and launch presets
- Preview the deterministic CREATE2 token address
- Simulate the transaction before submitting it
- Call `launchToken`, decode the `TokenLaunched` event, and show explorer links

## Factory constraints

Supply, maximum wallet size, maximum transaction size, graduation threshold,
pool fee, and restriction blocks are controlled by factory launch presets.
Regular launchers can select an enabled preset but cannot override its values.

The editable launch fields are token metadata, social links, the creator fee
wallet, the CREATE2 salt, and the optional initial buy amount.

## Pinata JWT security

The JWT is kept only in the current page memory. It is not written to project
files, browser storage, or application logs, but it is sent directly from the
browser to Pinata. Use a dedicated JWT with limited permissions and revoke it
after use.

## Build

```bash
npm run build
npx tsc --noEmit
```
