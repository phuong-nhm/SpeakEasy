// src/features/frontend/auth/hooks/useAuth.ts
"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";

import { useAuthContext } from "@/features/frontend/auth/contexts/AuthContext";
import { authService } from "@/features/frontend/auth/services/authService";
import { FormError } from "@/features/frontend/auth/types/auth";

const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export function useAuth() {
  const router = useRouter();
  const {
    establishSession,
    logout: contextLogout,
    ...authContext
  } = useAuthContext();

  const [surname, setSurname] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const { mutateAsync: login, isPending: loggingIn } = useMutation({
    mutationFn: async ({ email, password }: { email: string; password: string; }) => { await authService.login(email, password); await establishSession(); },
  });
  const { mutateAsync: register, isPending: registering } = useMutation({ mutationFn: authService.register });
  const isLoading = loggingIn || registering;
  const [errors, setErrors] = useState<FormError>({});

  const validateLoginForm = useCallback((): boolean => {
    const newErrors: FormError = {};
    if (!email.trim()) newErrors.email = "Email không được để trống";
    if (!password) newErrors.password = "Mật khẩu không được để trống";
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [email, password]);

  const validateRegisterForm = useCallback((): boolean => {
    const newErrors: FormError = {};
    if (!surname.trim()) newErrors.surname = "Họ không được để trống";
    if (!name.trim()) newErrors.name = "Tên không được để trống";
    if (!email.trim()) {
      newErrors.email = "Email không được để trống";
    } else if (!emailRegex.test(email)) {
      newErrors.email = "Email không đúng định dạng";
    }
    if (!password) {
      newErrors.password = "Mật khẩu không được để trống";
    } else if (password.length < 6) {
      newErrors.password = "Mật khẩu phải từ 6 ký tự trở lên";
    }
    if (!confirmPassword) {
      newErrors.confirmPassword = "Vui lòng xác nhận lại mật khẩu";
    } else if (password !== confirmPassword) {
      newErrors.confirmPassword = "Mật khẩu xác nhận không trùng khớp!";
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [confirmPassword, email, name, password, surname]);

  const clearForm = useCallback(() => {
    setSurname("");
    setName("");
    setEmail("");
    setPassword("");
    setConfirmPassword("");
    setErrors({});
  }, []);

  const handleLogin = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!validateLoginForm()) return;

      setErrors({});

      try {
        await login({ email, password });
        clearForm();
        router.push("/dashboard");
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Đã xảy ra lỗi không xác định";
        setErrors({ general: message });
      }
    },
    [clearForm, email, password, router, validateLoginForm, login],
  );

  const handleRegister = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!validateRegisterForm()) return;

      setErrors({});

      try {
        await register({ surname, name, email, password });
        await login({ email, password });
        clearForm();
        router.push("/dashboard");
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Đã xảy ra lỗi không xác định";
        setErrors({ general: message });
      }
    },
    [
      clearForm,
      email,
      name,
      password,
      router,
      surname,
      validateRegisterForm, login, register,
    ],
  );

  const logout = useCallback(() => {
    contextLogout();
    setErrors({});
    router.push("/");
  }, [contextLogout, router]);

  return {
    ...authContext,
    surname,
    setSurname,
    name,
    setName,
    email,
    setEmail,
    password,
    setPassword,
    confirmPassword,
    setConfirmPassword,
    isLoading,
    errors,
    handleLogin,
    handleRegister,
    logout,
  };
}
