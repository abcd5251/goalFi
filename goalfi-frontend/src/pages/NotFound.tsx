import { useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";

const NotFound = () => {
  const pathname = useRouterState({ select: s => s.location.pathname });

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", pathname);
  }, [pathname]);

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-6">
      <div className="text-center">
        <h1 className="mb-4 font-oxanium text-4xl font-bold text-[#F1F9FF]">404</h1>
        <p className="mb-4 font-oxanium text-xl text-[#9FBAD4]">Oops! Page not found</p>
        <a href="/" className="font-oxanium text-[#00E676] underline">
          Return to Home
        </a>
      </div>
    </div>
  );
};

export default NotFound;
