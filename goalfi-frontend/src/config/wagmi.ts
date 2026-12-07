import { createConfig } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { createCDPEmbeddedWalletConnector } from "@coinbase/cdp-wagmi";
import { cdpConfig } from "./cdp";
import { baseSepoliaTransport } from "./rpc";

// Create CDP connector
const cdpConnector = createCDPEmbeddedWalletConnector({
  cdpConfig,
  providerConfig: {
    chains: [baseSepolia],
    transports: {
      [baseSepolia.id]: baseSepoliaTransport,
    },
  },
});

export const wagmiConfig = createConfig({
  chains: [baseSepolia],
  connectors: [cdpConnector],
  transports: {
    [baseSepolia.id]: baseSepoliaTransport,
  },
});
