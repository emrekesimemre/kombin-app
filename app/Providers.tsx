"use client";

import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { usePathname } from "next/navigation";
import AppSplash from "./components/AppSplash";
import { SessionProvider } from "next-auth/react";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

export function Providers({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  return (
    <SessionProvider>
      {pathname !== '/' && <AppSplash />}
      {children}
      <ToastContainer
        position="top-center"
        autoClose={2500}
        pauseOnFocusLoss={false}
        icon={({ type }) => {
          const Icon = type === "success" ? CircleCheck : type === "error" ? CircleAlert :
            type === "warning" ? TriangleAlert : Info;
          return <Icon size={20} />;
        }}
      />
    </SessionProvider>
  );
}