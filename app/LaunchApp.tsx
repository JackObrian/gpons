"use client";

import {
  bytesToHex,
  createPublicClient,
  createWalletClient,
  custom,
  decodeEventLog,
  formatEther,
  formatUnits,
  http,
  isAddress,
  parseEther,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FACTORY_ABI,
  FACTORY_ADDRESS,
  ROBINHOOD_CHAIN,
} from "./contract";

type EthereumProvider = {
  request: (args: {
    method: string;
    params?: unknown[] | Record<string, unknown>;
  }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (
    event: string,
    listener: (...args: unknown[]) => void,
  ) => void;
};

declare global {
  interface Window {
    ethereum?: EthereumProvider;
  }
}

type DexConfig = {
  name: string;
  factory: Address;
  positionManager: Address;
  swapRouter: Address;
  poolFee: number;
  tickSpacing: number;
  enabled: boolean;
};

type LaunchConfig = {
  pairToken: Address;
  graduationThreshold: bigint;
  initialTick: number;
  supply: bigint;
  maxWalletBps: number;
  maxTxBps: number;
  restrictionBlocks: number;
  reservedFee: number;
  enabled: boolean;
  routerRequiresDeadline: boolean;
};

type Notice = {
  tone: "error" | "info" | "success";
  message: string;
};

type LaunchResult = {
  hash: Hex;
  token?: Address;
};

const publicClient = createPublicClient({
  chain: ROBINHOOD_CHAIN,
  transport: http(ROBINHOOD_CHAIN.rpcUrls.default.http[0]),
});

const fallbackDex: DexConfig = {
  name: "Uniswap V3",
  factory: "0x1f7d7550B1b028f7571E69A784071F0205FD2EfA",
  positionManager: "0x73991a25C818Bf1f1128dEAaB1492D45638DE0D3",
  swapRouter: "0xCaf681a66D020601342297493863E78C959E5cb2",
  poolFee: 10000,
  tickSpacing: 200,
  enabled: true,
};

const fallbackLaunch: LaunchConfig = {
  pairToken: "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
  graduationThreshold: 4200000000000000000n,
  initialTick: -204200,
  supply: 1000000000000000000000000000n,
  maxWalletBps: 500,
  maxTxBps: 550,
  restrictionBlocks: 2,
  reservedFee: 0,
  enabled: true,
  routerRequiresDeadline: false,
};

const shortAddress = (address?: string, size = 4) =>
  address ? `${address.slice(0, size + 2)}…${address.slice(-size)}` : "";

const cleanError = (error: unknown) => {
  const raw =
    error instanceof Error ? error.message : "The operation could not be completed. Please try again.";
  if (/User rejected|user rejected|denied/i.test(raw)) {
    return "The request was cancelled in your wallet.";
  }
  if (/insufficient funds/i.test(raw)) {
    return "Your wallet balance is too low to cover the launch fee and initial buy.";
  }
  if (/NotWhitelisted/i.test(raw)) {
    return "Public launches are closed and this wallet is not allowlisted.";
  }
  if (/LaunchFeeNotPaid/i.test(raw)) {
    return "The ETH value is lower than the onchain launch fee.";
  }
  return raw.length > 180 ? `${raw.slice(0, 180)}…` : raw;
};

export default function LaunchApp() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [account, setAccount] = useState<Address>();
  const [chainId, setChainId] = useState<number>();
  const [balance, setBalance] = useState<bigint>(0n);
  const [connecting, setConnecting] = useState(false);
  const [factoryLoading, setFactoryLoading] = useState(true);
  const [factoryOnline, setFactoryOnline] = useState(true);
  const [launchEnabled, setLaunchEnabled] = useState(true);
  const [launchFee, setLaunchFee] = useState(500000000000000n);
  const [dexConfigs, setDexConfigs] = useState<DexConfig[]>([fallbackDex]);
  const [launchConfigs, setLaunchConfigs] = useState<LaunchConfig[]>([
    fallbackLaunch,
  ]);
  const [dexId] = useState(0);
  const [launchConfigId, setLaunchConfigId] = useState(0);

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [telegram, setTelegram] = useState("");
  const [discord, setDiscord] = useState("");
  const [farcaster, setFarcaster] = useState("");
  const [feeWallet, setFeeWallet] = useState("");
  const [initialBuy, setInitialBuy] = useState("0");

  const [pinataJwt, setPinataJwt] = useState("");
  const [showJwt, setShowJwt] = useState(false);
  const [imageFile, setImageFile] = useState<File>();
  const [imagePreview, setImagePreview] = useState("");
  const [logoUri, setLogoUri] = useState("");
  const [metadataUri, setMetadataUri] = useState("");
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);

  const [salt, setSalt] = useState<Hex>(
    `0x${"0".repeat(64)}` as Hex,
  );
  const [predictedAddress, setPredictedAddress] = useState<Address>();
  const [predicting, setPredicting] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [launchStage, setLaunchStage] = useState("");
  const [notice, setNotice] = useState<Notice>();
  const [result, setResult] = useState<LaunchResult>();

  const activeDex = dexConfigs[dexId] ?? dexConfigs[0] ?? fallbackDex;
  const activeLaunch =
    launchConfigs[launchConfigId] ?? launchConfigs[0] ?? fallbackLaunch;
  const onCorrectChain = chainId === ROBINHOOD_CHAIN.id;
  const feeWalletAddress =
    feeWallet && isAddress(feeWallet) ? (feeWallet as Address) : zeroAddress;

  const tokenParams = useMemo(
    () => ({
      name: name.trim(),
      symbol: symbol.trim(),
      logo: logoUri.trim(),
      description: description.trim(),
      socials: {
        twitter: twitter.trim(),
        telegram: telegram.trim(),
        discord: discord.trim(),
        website: website.trim(),
        farcaster: farcaster.trim(),
      },
      feeWallet: feeWalletAddress,
    }),
    [
      name,
      symbol,
      logoUri,
      description,
      twitter,
      telegram,
      discord,
      website,
      farcaster,
      feeWalletAddress,
    ],
  );

  const initialBuyWei = useMemo(() => {
    try {
      return parseEther(initialBuy || "0");
    } catch {
      return 0n;
    }
  }, [initialBuy]);
  const totalValue = launchFee + initialBuyWei;

  const refreshFactory = useCallback(async () => {
    setFactoryLoading(true);
    try {
      const [fee, enabled, dexCountRaw, launchCountRaw] = await Promise.all([
        publicClient.readContract({
          address: FACTORY_ADDRESS,
          abi: FACTORY_ABI,
          functionName: "launchFee",
        }),
        publicClient.readContract({
          address: FACTORY_ADDRESS,
          abi: FACTORY_ABI,
          functionName: "launchEnabled",
        }),
        publicClient.readContract({
          address: FACTORY_ADDRESS,
          abi: FACTORY_ABI,
          functionName: "dexConfigCount",
        }),
        publicClient.readContract({
          address: FACTORY_ADDRESS,
          abi: FACTORY_ABI,
          functionName: "launchConfigCount",
        }),
      ]);
      const dexCount = Number(dexCountRaw);
      const launchCount = Number(launchCountRaw);
      const [dexes, launches] = await Promise.all([
        Promise.all(
          Array.from({ length: dexCount }, (_, id) =>
            publicClient.readContract({
              address: FACTORY_ADDRESS,
              abi: FACTORY_ABI,
              functionName: "getDexConfig",
              args: [BigInt(id)],
            }),
          ),
        ),
        Promise.all(
          Array.from({ length: launchCount }, (_, id) =>
            publicClient.readContract({
              address: FACTORY_ADDRESS,
              abi: FACTORY_ABI,
              functionName: "getLaunchConfig",
              args: [BigInt(id)],
            }),
          ),
        ),
      ]);
      setLaunchFee(fee);
      setLaunchEnabled(enabled);
      if (dexes.length) setDexConfigs(dexes as DexConfig[]);
      if (launches.length) setLaunchConfigs(launches as LaunchConfig[]);
      setFactoryOnline(true);
    } catch {
      setFactoryOnline(false);
      setNotice({
        tone: "info",
        message: "Live factory data is temporarily unavailable. Showing the latest verified configuration.",
      });
    } finally {
      setFactoryLoading(false);
    }
  }, []);

  const syncWallet = useCallback(async (provider: EthereumProvider) => {
    const [accountsRaw, chainRaw] = await Promise.all([
      provider.request({ method: "eth_accounts" }),
      provider.request({ method: "eth_chainId" }),
    ]);
    const accounts = accountsRaw as Address[];
    const nextChainId = Number.parseInt(chainRaw as string, 16);
    setAccount(accounts[0]);
    setChainId(nextChainId);
    if (accounts[0] && nextChainId === ROBINHOOD_CHAIN.id) {
      try {
        setBalance(
          await publicClient.getBalance({
            address: accounts[0],
          }),
        );
      } catch {
        setBalance(0n);
      }
    }
  }, []);

  useEffect(() => {
    setSalt(bytesToHex(crypto.getRandomValues(new Uint8Array(32))));
    void refreshFactory();
    const provider = window.ethereum;
    if (!provider) return;
    void syncWallet(provider);
    const handleAccounts = (...args: unknown[]) => {
      const accounts = args[0] as Address[];
      setAccount(accounts[0]);
      setPredictedAddress(undefined);
    };
    const handleChain = (...args: unknown[]) => {
      setChainId(Number.parseInt(args[0] as string, 16));
    };
    provider.on?.("accountsChanged", handleAccounts);
    provider.on?.("chainChanged", handleChain);
    return () => {
      provider.removeListener?.("accountsChanged", handleAccounts);
      provider.removeListener?.("chainChanged", handleChain);
    };
  }, [refreshFactory, syncWallet]);

  useEffect(
    () => () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    },
    [imagePreview],
  );

  useEffect(() => {
    setPredictedAddress(undefined);
  }, [tokenParams, dexId, launchConfigId, salt]);

  const switchNetwork = async (provider = window.ethereum) => {
    if (!provider) {
      setNotice({
        tone: "error",
        message: "No browser wallet detected. Install an EVM-compatible wallet first.",
      });
      return false;
    }
    const chainHex = `0x${ROBINHOOD_CHAIN.id.toString(16)}`;
    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: chainHex }],
      });
    } catch (error) {
      const code = (error as { code?: number }).code;
      if (code !== 4902) throw error;
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: chainHex,
            chainName: ROBINHOOD_CHAIN.name,
            nativeCurrency: ROBINHOOD_CHAIN.nativeCurrency,
            rpcUrls: ROBINHOOD_CHAIN.rpcUrls.default.http,
            blockExplorerUrls: [
              ROBINHOOD_CHAIN.blockExplorers.default.url,
            ],
          },
        ],
      });
    }
    setChainId(ROBINHOOD_CHAIN.id);
    return true;
  };

  const connectWallet = async () => {
    const provider = window.ethereum;
    if (!provider) {
      setNotice({
        tone: "error",
        message: "No browser wallet detected. Install MetaMask, Rabby, or another EVM wallet.",
      });
      return;
    }
    setConnecting(true);
    setNotice(undefined);
    try {
      const accounts = (await provider.request({
        method: "eth_requestAccounts",
      })) as Address[];
      if (!accounts[0]) throw new Error("The wallet did not return an account.");
      setAccount(accounts[0]);
      await switchNetwork(provider);
      await syncWallet(provider);
    } catch (error) {
      setNotice({ tone: "error", message: cleanError(error) });
    } finally {
      setConnecting(false);
    }
  };

  const chooseImage = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setNotice({ tone: "error", message: "Choose a PNG, JPG, WEBP, or GIF image." });
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setNotice({ tone: "error", message: "Keep the image under 8 MB." });
      return;
    }
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setLogoUri("");
    setMetadataUri("");
    setNotice(undefined);
  };

  const uploadMetadata = async () => {
    if (!pinataJwt.trim()) {
      setNotice({ tone: "error", message: "Enter your Pinata JWT first." });
      return;
    }
    if (!imageFile) {
      setNotice({ tone: "error", message: "Choose a token logo first." });
      return;
    }
    if (!name.trim() || !symbol.trim()) {
      setNotice({ tone: "error", message: "Enter the token name and symbol before uploading metadata." });
      return;
    }
    setUploading(true);
    setNotice({ tone: "info", message: "Uploading the image and generating metadata…" });
    try {
      const body = new FormData();
      body.append("file", imageFile);
      body.append(
        "pinataMetadata",
        JSON.stringify({ name: `${symbol.trim()}-logo` }),
      );
      const imageResponse = await fetch(
        "https://api.pinata.cloud/pinning/pinFileToIPFS",
        {
          method: "POST",
          headers: { Authorization: `Bearer ${pinataJwt.trim()}` },
          body,
        },
      );
      if (!imageResponse.ok) {
        throw new Error(`Pinata image upload failed (${imageResponse.status}).`);
      }
      const imagePayload = (await imageResponse.json()) as {
        IpfsHash: string;
      };
      const image = `ipfs://${imagePayload.IpfsHash}`;
      const metadata = {
        name: name.trim(),
        symbol: symbol.trim(),
        description: description.trim(),
        image,
        external_url: website.trim() || undefined,
        properties: {
          socials: {
            twitter: twitter.trim() || undefined,
            telegram: telegram.trim() || undefined,
            discord: discord.trim() || undefined,
            farcaster: farcaster.trim() || undefined,
          },
          factory: FACTORY_ADDRESS,
          chainId: ROBINHOOD_CHAIN.id,
        },
      };
      const metadataResponse = await fetch(
        "https://api.pinata.cloud/pinning/pinJSONToIPFS",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${pinataJwt.trim()}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            pinataContent: metadata,
            pinataMetadata: { name: `${symbol.trim()}-metadata.json` },
          }),
        },
      );
      if (!metadataResponse.ok) {
        throw new Error(`Pinata metadata upload failed (${metadataResponse.status}).`);
      }
      const metadataPayload = (await metadataResponse.json()) as {
        IpfsHash: string;
      };
      setLogoUri(image);
      setMetadataUri(`ipfs://${metadataPayload.IpfsHash}`);
      setNotice({
        tone: "success",
        message: "Image and metadata uploaded to IPFS. The logo URI will be written onchain.",
      });
    } catch (error) {
      setNotice({ tone: "error", message: cleanError(error) });
    } finally {
      setUploading(false);
    }
  };

  const predictAddress = async () => {
    if (!account) {
      await connectWallet();
      return;
    }
    if (!name.trim() || !symbol.trim()) {
      setNotice({ tone: "error", message: "Enter the token name and symbol first." });
      return;
    }
    if (feeWallet && !isAddress(feeWallet)) {
      setNotice({ tone: "error", message: "The creator fee wallet address is invalid." });
      return;
    }
    setPredicting(true);
    try {
      const predicted = await publicClient.readContract({
        address: FACTORY_ADDRESS,
        abi: FACTORY_ABI,
        functionName: "predictTokenAddress",
        args: [
          tokenParams,
          BigInt(launchConfigId),
          BigInt(dexId),
          salt,
          account,
        ],
      });
      setPredictedAddress(predicted);
      setNotice({
        tone: "success",
        message: "The deterministic token address has been calculated from the current parameters.",
      });
    } catch (error) {
      setNotice({ tone: "error", message: cleanError(error) });
    } finally {
      setPredicting(false);
    }
  };

  const regenerateSalt = () => {
    setSalt(bytesToHex(crypto.getRandomValues(new Uint8Array(32))));
    setPredictedAddress(undefined);
  };

  const launchToken = async () => {
    if (!account) {
      await connectWallet();
      return;
    }
    if (!onCorrectChain) {
      try {
        await switchNetwork();
      } catch (error) {
        setNotice({ tone: "error", message: cleanError(error) });
      }
      return;
    }
    if (!name.trim() || !symbol.trim()) {
      setNotice({ tone: "error", message: "Token name and symbol are required." });
      return;
    }
    if (feeWallet && !isAddress(feeWallet)) {
      setNotice({ tone: "error", message: "The creator fee wallet address is invalid." });
      return;
    }
    if (!confirmed) {
      setNotice({ tone: "error", message: "Confirm the onchain parameters and mainnet risk first." });
      return;
    }
    if (!launchEnabled) {
      setNotice({ tone: "error", message: "The factory is not open for public launches." });
      return;
    }
    if (!activeDex.enabled || !activeLaunch.enabled) {
      setNotice({ tone: "error", message: "The selected onchain configuration is disabled." });
      return;
    }
    const provider = window.ethereum;
    if (!provider) return;

    setLaunching(true);
    setResult(undefined);
    setNotice(undefined);
    try {
      const providerClient = createPublicClient({
        chain: ROBINHOOD_CHAIN,
        transport: custom(provider),
      });
      const walletClient = createWalletClient({
        account,
        chain: ROBINHOOD_CHAIN,
        transport: custom(provider),
      });
      const value = launchFee + initialBuyWei;
      setLaunchStage("Checking onchain parameters…");
      await providerClient.simulateContract({
        account,
        address: FACTORY_ADDRESS,
        abi: FACTORY_ABI,
        functionName: "launchToken",
        args: [
          tokenParams,
          BigInt(launchConfigId),
          BigInt(dexId),
          salt,
        ],
        value,
      });
      setLaunchStage("Confirm the transaction in your wallet…");
      const hash = await walletClient.writeContract({
        account,
        address: FACTORY_ADDRESS,
        abi: FACTORY_ABI,
        functionName: "launchToken",
        args: [
          tokenParams,
          BigInt(launchConfigId),
          BigInt(dexId),
          salt,
        ],
        value,
      });
      setLaunchStage("Transaction submitted. Waiting for mainnet confirmation…");
      setResult({ hash });
      const receipt = await providerClient.waitForTransactionReceipt({ hash });
      let token: Address | undefined;
      for (const log of receipt.logs) {
        try {
          const decoded = decodeEventLog({
            abi: FACTORY_ABI,
            data: log.data,
            topics: log.topics,
          });
          if (decoded.eventName === "TokenLaunched") {
            token = decoded.args.token;
            break;
          }
        } catch {
          // Other receipt logs are expected.
        }
      }
      setResult({ hash, token });
      setLaunchStage("");
      setNotice({
        tone: "success",
        message: "Token deployed, pool created, and liquidity position locked.",
      });
      setBalance(await providerClient.getBalance({ address: account }));
    } catch (error) {
      setLaunchStage("");
      setNotice({ tone: "error", message: cleanError(error) });
    } finally {
      setLaunching(false);
    }
  };

  const primaryActionLabel = !account
    ? "Connect wallet to continue"
    : !onCorrectChain
      ? "Switch to Robinhood Chain"
      : launching
        ? launchStage || "Processing…"
        : "Confirm & launch token";

  const currentStep = result?.token
    ? 4
    : confirmed
      ? 3
      : logoUri || metadataUri
        ? 2
        : name || symbol
          ? 1
          : 0;

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="PON Launch home">
          <span className="brand-mark">P</span>
          <span>PON / LAUNCH</span>
        </a>
        <div className="topbar-center">
          <span>FACTORY</span>
          <a
            href={`${ROBINHOOD_CHAIN.blockExplorers.default.url}/address/${FACTORY_ADDRESS}`}
            target="_blank"
            rel="noreferrer"
          >
            {shortAddress(FACTORY_ADDRESS, 6)} ↗
          </a>
          <a
            className="creator-top-link"
            href="https://x.com/JackObrian7"
            target="_blank"
            rel="noreferrer"
          >
            X / @JackObrian7 ↗
          </a>
          <a
            href="https://github.com/JackObrian/gpons"
            target="_blank"
            rel="noreferrer"
          >
            GH / gpons ↗
          </a>
        </div>
        <div className="wallet-area">
          <div className={`network-pill ${onCorrectChain ? "online" : ""}`}>
            <span className="status-dot" />
            {onCorrectChain ? "Robinhood Mainnet" : "Chain 4663"}
          </div>
          <button
            className="wallet-button"
            type="button"
            onClick={connectWallet}
            disabled={connecting}
          >
            {account ? (
              <>
                <span className="wallet-orb" />
                <span>{shortAddress(account)}</span>
              </>
            ) : connecting ? (
              "Connecting…"
            ) : (
              "Connect wallet"
            )}
          </button>
        </div>
      </header>

      <main id="top">
        <section className="hero">
          <div className="hero-orbit orbit-one" />
          <div className="hero-orbit orbit-two" />
          <div className="hero-copy">
            <p className="eyebrow">PON FACTORY · ROBINHOOD CHAIN</p>
            <h1>
              Take an idea.
              <br />
              <span>Put it onchain.</span>
            </h1>
            <p className="hero-description">
              Upload metadata, select a factory preset, then deploy the token,
              create its pool, and lock the liquidity position in one transaction.
            </p>
            <div className="creator-links">
              <a
                className="creator-link"
                href="https://x.com/JackObrian7"
                target="_blank"
                rel="noreferrer"
              >
                CREATED BY <strong>@JackObrian7</strong> ↗
              </a>
              <a
                className="creator-link"
                href="https://github.com/JackObrian/gpons"
                target="_blank"
                rel="noreferrer"
              >
                GITHUB <strong>JackObrian/gpons</strong> ↗
              </a>
            </div>
          </div>
          <div className="hero-fact">
            <div className="hero-fact-label">
              <span>LIVE FACTORY</span>
              <span
                className={`live-indicator ${factoryOnline ? "active" : ""}`}
              />
            </div>
            <div className="hero-fee">{formatEther(launchFee)} ETH</div>
            <div className="hero-fact-bottom">
              <span>LAUNCH FEE</span>
              <span>CHAIN ID / 4663</span>
            </div>
          </div>
        </section>

        <section className="workspace">
          <aside className="step-rail" aria-label="Launch steps">
            <p className="rail-label">LAUNCH SEQUENCE</p>
            {[
              ["01", "Token details", "Token identity"],
              ["02", "Media", "Pinata / IPFS"],
              ["03", "Economics", "Onchain preset"],
              ["04", "Launch", "Sign & deploy"],
            ].map(([number, title, detail], index) => (
              <a
                className={`rail-step ${
                  index <= currentStep ? "active" : ""
                }`}
                href={`#step-${index + 1}`}
                key={number}
              >
                <span className="rail-number">{number}</span>
                <span>
                  <strong>{title}</strong>
                  <small>{detail}</small>
                </span>
              </a>
            ))}
            <div className="rail-note">
              <span>MAINNET</span>
              This tool submits a real mainnet transaction. Review every field
              before signing.
            </div>
          </aside>

          <div className="form-column">
            {notice && (
              <div className={`notice ${notice.tone}`} role="status">
                <span>
                  {notice.tone === "success"
                    ? "✓"
                    : notice.tone === "error"
                      ? "!"
                      : "i"}
                </span>
                <p>{notice.message}</p>
                <button
                  type="button"
                  onClick={() => setNotice(undefined)}
                  aria-label="Dismiss notice"
                >
                  ×
                </button>
              </div>
            )}

            <section className="form-card" id="step-1">
              <div className="section-heading">
                <div>
                  <span className="section-index">01</span>
                  <p>IDENTITY</p>
                </div>
                <h2>Token details</h2>
                <span className="required-note">* REQUIRED</span>
              </div>
              <div className="field-grid two-columns">
                <label className="field">
                  <span>
                    Token name <b>*</b>
                  </span>
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="e.g. Pon Protocol"
                    maxLength={48}
                    autoComplete="off"
                  />
                  <small>{name.length}/48</small>
                </label>
                <label className="field">
                  <span>
                    Token symbol <b>*</b>
                  </span>
                  <div className="input-affix">
                    <span>$</span>
                    <input
                      value={symbol}
                      onChange={(event) =>
                        setSymbol(
                          event.target.value
                            .toUpperCase()
                            .replace(/[^A-Z0-9]/g, ""),
                        )
                      }
                      placeholder="PON"
                      maxLength={12}
                      autoComplete="off"
                    />
                  </div>
                  <small>{symbol.length}/12</small>
                </label>
              </div>
              <label className="field">
                <span>Project description</span>
                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Describe the token utility, narrative, or community."
                  maxLength={600}
                  rows={5}
                />
                <small>{description.length}/600</small>
              </label>
              <div className="field-divider">
                <span>SOCIAL LINKS</span>
                <i />
              </div>
              <div className="field-grid two-columns compact">
                {[
                  ["Website", website, setWebsite, "https://"],
                  ["X / Twitter", twitter, setTwitter, "https://x.com/..."],
                  ["Telegram", telegram, setTelegram, "https://t.me/..."],
                  ["Discord", discord, setDiscord, "https://discord.gg/..."],
                  [
                    "Farcaster",
                    farcaster,
                    setFarcaster,
                    "https://warpcast.com/...",
                  ],
                ].map(([label, value, setter, placeholder]) => (
                  <label className="field" key={label as string}>
                    <span>{label as string}</span>
                    <input
                      value={value as string}
                      onChange={(event) =>
                        (setter as (value: string) => void)(event.target.value)
                      }
                      placeholder={placeholder as string}
                      inputMode="url"
                    />
                  </label>
                ))}
              </div>
            </section>

            <section className="form-card" id="step-2">
              <div className="section-heading">
                <div>
                  <span className="section-index">02</span>
                  <p>MEDIA</p>
                </div>
                <h2>Logo & metadata</h2>
                <span className="optional-note">IPFS</span>
              </div>

              <div
                className={`dropzone ${dragging ? "dragging" : ""} ${
                  imagePreview ? "has-image" : ""
                }`}
                onDragEnter={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragOver={(event) => event.preventDefault()}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  chooseImage(event.dataTransfer.files[0]);
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(event) => chooseImage(event.target.files?.[0])}
                  hidden
                />
                {imagePreview ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imagePreview} alt="Token logo preview" />
                    <div className="dropzone-copy">
                      <span className="file-ready">READY TO PIN</span>
                      <strong>{imageFile?.name}</strong>
                      <small>
                        {imageFile
                          ? `${(imageFile.size / 1024 / 1024).toFixed(2)} MB`
                          : ""}
                      </small>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        Replace image
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    className="dropzone-empty"
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <span className="upload-symbol">↑</span>
                    <strong>Drop a logo here, or click to browse</strong>
                    <small>PNG / JPG / WEBP / GIF · MAX 8 MB</small>
                  </button>
                )}
              </div>

              <div className="pinata-panel">
                <div className="pinata-title">
                  <span className="pinata-mark">P</span>
                  <div>
                    <strong>Pinata JWT</strong>
                    <small>Kept in page memory only; never written to project files</small>
                  </div>
                  <span className="client-badge">CLIENT SIDE</span>
                </div>
                <label className="jwt-input">
                  <span className="sr-only">Pinata JWT</span>
                  <input
                    type={showJwt ? "text" : "password"}
                    value={pinataJwt}
                    onChange={(event) => setPinataJwt(event.target.value)}
                    placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    onClick={() => setShowJwt((value) => !value)}
                  >
                    {showJwt ? "Hide" : "Show"}
                  </button>
                </label>
                <div className="pinata-actions">
                  <p>
                    Your JWT is sent directly from this browser to Pinata. Use a
                    dedicated key with limited permissions and revoke it after use.
                  </p>
                  <button
                    className="upload-button"
                    type="button"
                    onClick={uploadMetadata}
                    disabled={uploading}
                  >
                    {uploading ? "Uploading…" : "Upload to IPFS"}
                    <span>↗</span>
                  </button>
                </div>
              </div>

              <div className="uri-grid">
                <label className="field">
                  <span>Onchain logo URI</span>
                  <input
                    value={logoUri}
                    onChange={(event) => setLogoUri(event.target.value)}
                    placeholder="ipfs://... (or enter a URI manually)"
                    spellCheck={false}
                  />
                </label>
                <div className={`metadata-output ${metadataUri ? "ready" : ""}`}>
                  <span>METADATA JSON</span>
                  {metadataUri ? (
                    <a
                      href={metadataUri.replace(
                        "ipfs://",
                        "https://gateway.pinata.cloud/ipfs/",
                      )}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {shortAddress(metadataUri, 8)} ↗
                    </a>
                  ) : (
                    <small>Generated after upload</small>
                  )}
                </div>
              </div>
              <p className="inline-note">
                The factory stores the name, symbol, logo URI, description, and
                social links directly in the token contract. The metadata JSON
                is uploaded separately for indexing and presentation.
              </p>
            </section>

            <section className="form-card" id="step-3">
              <div className="section-heading">
                <div>
                  <span className="section-index">03</span>
                  <p>ECONOMICS</p>
                </div>
                <h2>Onchain economics</h2>
                <span className="locked-note">FACTORY PRESET</span>
              </div>
              <div className="preset-banner">
                <div>
                  <span>LAUNCH CONFIG</span>
                  <strong>#{launchConfigId} · PON standard curve</strong>
                </div>
                <label>
                  <span className="sr-only">Select launch configuration</span>
                  <select
                    value={launchConfigId}
                    onChange={(event) =>
                      setLaunchConfigId(Number(event.target.value))
                    }
                  >
                    {launchConfigs.map((config, index) => (
                      <option value={index} key={config.pairToken}>
                        Preset #{index} {config.enabled ? "· Enabled" : "· Disabled"}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="metric-grid">
                <div className="metric acid">
                  <span>Total supply</span>
                  <strong>
                    {Number(formatUnits(activeLaunch.supply, 18)).toLocaleString(
                      "en-US",
                    )}
                  </strong>
                  <small>FIXED SUPPLY</small>
                </div>
                <div className="metric">
                  <span>Max wallet</span>
                  <strong>{activeLaunch.maxWalletBps / 100}%</strong>
                  <small>MAX WALLET</small>
                </div>
                <div className="metric">
                  <span>Max transaction</span>
                  <strong>{activeLaunch.maxTxBps / 100}%</strong>
                  <small>MAX TX</small>
                </div>
                <div className="metric">
                  <span>Restricted blocks</span>
                  <strong>{activeLaunch.restrictionBlocks}</strong>
                  <small>BLOCKS</small>
                </div>
              </div>
              <div className="field-grid two-columns">
                <label className="field">
                  <span>Creator / fee recipient wallet</span>
                  <input
                    value={feeWallet}
                    onChange={(event) => setFeeWallet(event.target.value)}
                    placeholder={account || "0x… (leave blank to use connected wallet)"}
                    spellCheck={false}
                  />
                  <small>
                    Also receives the initial buy. Leave blank to use the launcher wallet.
                  </small>
                </label>
                <label className="field">
                  <span>Initial buy amount</span>
                  <div className="input-suffix">
                    <input
                      value={initialBuy}
                      onChange={(event) =>
                        setInitialBuy(
                          event.target.value.replace(/[^0-9.]/g, ""),
                        )
                      }
                      inputMode="decimal"
                      placeholder="0"
                    />
                    <span>ETH</span>
                  </div>
                  <small>Optional; executed atomically during launch. Launch fee excluded.</small>
                </label>
              </div>
              <div className="chain-config">
                <div>
                  <span>DEX</span>
                  <strong>{activeDex.name}</strong>
                </div>
                <div>
                  <span>Pool fee</span>
                  <strong>{activeDex.poolFee / 10000}%</strong>
                </div>
                <div>
                  <span>Graduation threshold</span>
                  <strong>
                    {Number(
                      formatUnits(activeLaunch.graduationThreshold, 18),
                    ).toLocaleString()}{" "}
                    PAIR
                  </strong>
                </div>
                <div>
                  <span>Pair token</span>
                  <a
                    href={`${ROBINHOOD_CHAIN.blockExplorers.default.url}/address/${activeLaunch.pairToken}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {shortAddress(activeLaunch.pairToken, 6)} ↗
                  </a>
                </div>
              </div>
              <p className="inline-note warning">
                Supply, wallet and transaction limits, pool fee, and related
                economics are fixed by the factory preset. The frontend cannot
                override them; it can only select enabled presets.
              </p>
            </section>

            <section className="form-card final-card" id="step-4">
              <div className="section-heading">
                <div>
                  <span className="section-index">04</span>
                  <p>DEPLOY</p>
                </div>
                <h2>Review & launch</h2>
                <span className="mainnet-note">REAL FUNDS</span>
              </div>
              <div className="salt-row">
                <div>
                  <span>CREATE2 SALT</span>
                  <code>{shortAddress(salt, 10)}</code>
                </div>
                <button type="button" onClick={regenerateSalt}>
                  Regenerate
                </button>
              </div>
              <div className="prediction-row">
                <div>
                  <span>Predicted token address</span>
                  {predictedAddress ? (
                    <a
                      href={`${ROBINHOOD_CHAIN.blockExplorers.default.url}/address/${predictedAddress}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {predictedAddress}
                    </a>
                  ) : (
                    <small>Enter a name and symbol, then connect a wallet to calculate</small>
                  )}
                </div>
                <button
                  type="button"
                  onClick={predictAddress}
                  disabled={predicting}
                >
                  {predicting ? "Calculating…" : "Calculate address"}
                </button>
              </div>
              <label className="confirm-check">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                />
                <span>
                  I have reviewed the metadata, factory preset, and recipient
                  address. I understand this is a real Robinhood Chain mainnet
                  transaction and deployment cannot be reversed.
                </span>
              </label>
            </section>
          </div>

          <aside className="summary-column">
            <div className="summary-card">
              <div className="summary-top">
                <span>LAUNCH BRIEF</span>
                <span className={factoryOnline ? "factory-live" : "factory-warn"}>
                  {factoryLoading
                    ? "SYNCING"
                    : factoryOnline
                      ? "FACTORY LIVE"
                      : "USING CACHE"}
                </span>
              </div>
              <div className="token-preview">
                <div
                  className={`token-logo ${imagePreview ? "with-image" : ""}`}
                >
                  {imagePreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={imagePreview} alt="" />
                  ) : (
                    <span>{symbol.slice(0, 1) || "P"}</span>
                  )}
                </div>
                <div>
                  <strong>{name || "Your token"}</strong>
                  <span>${symbol || "SYMBOL"}</span>
                </div>
              </div>
              <div className="summary-rule" />
              <dl className="summary-list">
                <div>
                  <dt>Network</dt>
                  <dd>Robinhood Chain</dd>
                </div>
                <div>
                  <dt>DEX / pool fee</dt>
                  <dd>
                    {activeDex.name} · {activeDex.poolFee / 10000}%
                  </dd>
                </div>
                <div>
                  <dt>Supply</dt>
                  <dd>
                    {Number(formatUnits(activeLaunch.supply, 18)).toLocaleString(
                      "en-US",
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Launch fee</dt>
                  <dd>{formatEther(launchFee)} ETH</dd>
                </div>
                <div>
                  <dt>Initial buy</dt>
                  <dd>{initialBuy || "0"} ETH</dd>
                </div>
              </dl>
              <div className="summary-total">
                <span>Wallet will send</span>
                <strong>{formatEther(totalValue)} ETH</strong>
                <small>Estimated gas not included</small>
              </div>
              {account && (
                <div className="wallet-balance">
                  <span>Available balance</span>
                  <span>{Number(formatEther(balance)).toFixed(4)} ETH</span>
                </div>
              )}
              <button
                className="launch-button"
                type="button"
                onClick={launchToken}
                disabled={launching}
              >
                <span>{primaryActionLabel}</span>
                <b>↗</b>
              </button>
              <p className="launch-disclaimer">
                This transaction calls the verified PonsLaunchFactory. Verify the
                destination and ETH value again in your wallet.
              </p>
            </div>
            <a
              className="contract-card"
              href={`${ROBINHOOD_CHAIN.blockExplorers.default.url}/address/${FACTORY_ADDRESS}?tab=contract`}
              target="_blank"
              rel="noreferrer"
            >
              <div>
                <span>VERIFIED CONTRACT</span>
                <strong>PonsLaunchFactory</strong>
              </div>
              <span>↗</span>
            </a>
          </aside>
        </section>
      </main>

      <footer>
        <span>PON / LAUNCH · LOCAL TOOL</span>
        <a
          href="https://x.com/JackObrian7"
          target="_blank"
          rel="noreferrer"
        >
          X / @JackObrian7 ↗
        </a>
        <a
          href="https://github.com/JackObrian/gpons"
          target="_blank"
          rel="noreferrer"
        >
          GITHUB / JackObrian/gpons ↗
        </a>
        <span>BUILT FOR ROBINHOOD CHAIN</span>
      </footer>

      {result && (
        <div className="result-overlay" role="dialog" aria-modal="true">
          <div className="result-modal">
            <button
              className="result-close"
              type="button"
              onClick={() => setResult(undefined)}
              aria-label="Close transaction result"
            >
              ×
            </button>
            {result.token ? (
              <>
                <div className="result-burst">✓</div>
                <span className="result-kicker">TOKEN IS LIVE</span>
                <h2>Launch complete.</h2>
                <p>
                  The token is deployed, the V3 pool is live, and the position
                  NFT is secured by the PON Locker.
                </p>
                <div className="result-address">
                  <span>TOKEN CONTRACT</span>
                  <code>{result.token}</code>
                </div>
                <div className="result-actions">
                  <a
                    href={`${ROBINHOOD_CHAIN.blockExplorers.default.url}/address/${result.token}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View token ↗
                  </a>
                  <a
                    href={`${ROBINHOOD_CHAIN.blockExplorers.default.url}/tx/${result.hash}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View transaction ↗
                  </a>
                </div>
              </>
            ) : (
              <>
                <div className="result-spinner" />
                <span className="result-kicker">TRANSACTION SENT</span>
                <h2>Waiting for confirmation.</h2>
                <p>
                  The transaction is on Robinhood Chain. Keep your wallet open
                  while it confirms.
                </p>
                <a
                  className="pending-link"
                  href={`${ROBINHOOD_CHAIN.blockExplorers.default.url}/tx/${result.hash}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  View on explorer ↗
                </a>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
