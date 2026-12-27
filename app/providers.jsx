"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import StyledComponentsRegistry from "./lib/styledComponentsRegistry.jsx";
import { NavigationProgressProvider } from "../src/components/app/NavigationProgress.jsx";

const AppToaster = dynamic(
  () =>
    import("../src/components/app/AppToaster.jsx").then(
      (module) => module.AppToaster,
    ),
  { ssr: false },
);

const MARKETING_PATHS = new Set(["/", "/landing"]);

export default function Providers({ children }) {
  const pathname = usePathname();
  const shouldMountToaster = !MARKETING_PATHS.has(pathname);

  return (
    <StyledComponentsRegistry>
      <NavigationProgressProvider>
        {shouldMountToaster && <AppToaster />}
        {children}
      </NavigationProgressProvider>
    </StyledComponentsRegistry>
  );
}
