import { defineChain, type Address } from "viem";

export const FACTORY_ADDRESS =
  "0xA5aAb3F0c6EeadF30Ef1D3Eb997108E976351feB" as Address;

export const ROBINHOOD_CHAIN = defineChain({
  id: 4663,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://rpc.mainnet.chain.robinhood.com"] },
  },
  blockExplorers: {
    default: {
      name: "Robinhood Chain Explorer",
      url: "https://robinhoodchain.blockscout.com",
    },
  },
});

const tokenParams = [
  { name: "name", type: "string" },
  { name: "symbol", type: "string" },
  { name: "logo", type: "string" },
  { name: "description", type: "string" },
  {
    name: "socials",
    type: "tuple",
    components: [
      { name: "twitter", type: "string" },
      { name: "telegram", type: "string" },
      { name: "discord", type: "string" },
      { name: "website", type: "string" },
      { name: "farcaster", type: "string" },
    ],
  },
  { name: "feeWallet", type: "address" },
] as const;

export const FACTORY_ABI = [
  {
    type: "function",
    name: "launchFee",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "launchEnabled",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "dexConfigCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "launchConfigCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "getDexConfig",
    stateMutability: "view",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "name", type: "string" },
          { name: "factory", type: "address" },
          { name: "positionManager", type: "address" },
          { name: "swapRouter", type: "address" },
          { name: "poolFee", type: "uint24" },
          { name: "tickSpacing", type: "int24" },
          { name: "enabled", type: "bool" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "getLaunchConfig",
    stateMutability: "view",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "pairToken", type: "address" },
          { name: "graduationThreshold", type: "uint256" },
          { name: "initialTick", type: "int24" },
          { name: "supply", type: "uint256" },
          { name: "maxWalletBps", type: "uint16" },
          { name: "maxTxBps", type: "uint16" },
          { name: "restrictionBlocks", type: "uint32" },
          { name: "reservedFee", type: "uint24" },
          { name: "enabled", type: "bool" },
          { name: "routerRequiresDeadline", type: "bool" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "predictTokenAddress",
    stateMutability: "view",
    inputs: [
      { name: "params", type: "tuple", components: tokenParams },
      { name: "launchConfigId", type: "uint256" },
      { name: "dexId", type: "uint256" },
      { name: "salt", type: "bytes32" },
      { name: "tokenDeployer", type: "address" },
    ],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "launchToken",
    stateMutability: "payable",
    inputs: [
      { name: "params", type: "tuple", components: tokenParams },
      { name: "launchConfigId", type: "uint256" },
      { name: "dexId", type: "uint256" },
      { name: "salt", type: "bytes32" },
    ],
    outputs: [{ name: "token", type: "address" }],
  },
  {
    type: "event",
    name: "TokenLaunched",
    anonymous: false,
    inputs: [
      { indexed: true, name: "token", type: "address" },
      { indexed: true, name: "deployer", type: "address" },
      { indexed: true, name: "dexFactory", type: "address" },
      { indexed: false, name: "pairToken", type: "address" },
      { indexed: false, name: "pool", type: "address" },
      { indexed: false, name: "dexId", type: "uint256" },
      { indexed: false, name: "launchConfigId", type: "uint256" },
      { indexed: false, name: "positionId", type: "uint256" },
      { indexed: false, name: "restrictionsEndBlock", type: "uint256" },
      { indexed: false, name: "initialBuyAmount", type: "uint256" },
    ],
  },
] as const;
