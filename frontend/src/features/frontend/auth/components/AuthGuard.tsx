"use client";

import { useRouter } from "next/navigation";
import { Fragment, useEffect } from "react";

import { useAuth } from "@/features/frontend/auth/hooks/useAuth";

export function AuthGuard({ children }: { children: React.ReactNode; }) {
  const router = useRouter();
  const { isAuthenticated, isInitialized, sessionId } = useAuth();

  useEffect(() => {
    if (!isInitialized) return;

    if (!isAuthenticated) {
      router.replace("/login");
    }
  }, [isInitialized, isAuthenticated, router]);

  if (!isInitialized || !isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-500">Đang kiểm tra đăng nhập...</p>
      </div>
    );
  }

  return <Fragment key={sessionId}>{children}</Fragment>;
}
