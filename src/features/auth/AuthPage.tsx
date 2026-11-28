import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { Button, Card, Field, inputClass } from '../../components/ui/primitives';
import { ApiClientError } from '../../services/api/apiClient';
import { cn } from '../../lib/utils';

const setupSchema = z.object({
  fullName: z.string().min(2, 'Enter administrator full name'),
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export function AuthPage() {
  const { t } = useTranslation();
  const { needsSetup, language, setLanguage, bootstrapSuperAdmin, login } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

  const setupForm = useForm<z.infer<typeof setupSchema>>({
    resolver: zodResolver(setupSchema),
    defaultValues: {
      fullName: 'Super Administrator',
      email: 'admin@mentorium.edu.bd',
      password: '',
    },
  });

  const loginForm = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: 'admin@mentorium.edu.bd',
      password: '',
    },
  });

  const onSetupSubmit = async (values: z.infer<typeof setupSchema>) => {
    setServerError(null);
    try {
      await bootstrapSuperAdmin(values);
    } catch (err) {
      setServerError(err instanceof ApiClientError ? err.message : 'Unable to complete setup.');
    }
  };

  const onLoginSubmit = async (values: z.infer<typeof loginSchema>) => {
    setServerError(null);
    try {
      await login(values);
    } catch (err) {
      setServerError(err instanceof ApiClientError ? err.message : 'Unable to sign in.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] flex flex-col justify-between px-4 py-8">
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-[10px] bg-[#243B64] text-white flex items-center justify-center font-bold text-[15px]">
            M
          </div>
          <div>
            <p className="text-[15px] font-bold text-[#243B64] leading-tight">
              {t('brand.shortName')}
            </p>
            <p className="text-[12px] text-[#64748B] leading-tight">
              {t('brand.fullName')}
            </p>
          </div>
        </div>

        <div className="inline-flex items-center bg-white border border-[#E7EBF2] rounded-[8px] p-0.5">
          <button
            type="button"
            onClick={() => setLanguage('en')}
            className={cn(
              'h-8 px-3 rounded-[6px] text-[12px] font-semibold cursor-pointer',
              language === 'en' ? 'bg-[#4263EB] text-white' : 'text-[#64748B]'
            )}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => setLanguage('bn')}
            className={cn(
              'h-8 px-3 rounded-[6px] text-[12px] font-semibold cursor-pointer',
              language === 'bn' ? 'bg-[#4263EB] text-white' : 'text-[#64748B]'
            )}
          >
            বাংলা
          </button>
        </div>
      </div>

      <main className="w-full max-w-[440px] mx-auto my-8">
        <Card className="p-6 sm:p-8">
          <div className="mb-6">
            <div className="h-11 w-11 rounded-[12px] bg-[#EEF2FF] text-[#4263EB] flex items-center justify-center mb-4">
              {needsSetup ? <ShieldCheck className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
            </div>
            <h1 className="text-[22px] font-bold text-[#243B64] tracking-[-0.015em]">
              {needsSetup ? t('auth.setupHeading') : t('auth.loginHeading')}
            </h1>
            <p className="text-[13.5px] text-[#64748B] mt-1.5 leading-relaxed">
              {needsSetup ? t('auth.setupDesc') : t('auth.loginDesc')}
            </p>
          </div>

          {serverError && (
            <div
              role="alert"
              className="mb-4 px-3.5 py-2.5 rounded-[8px] bg-[#FFF0F0] border border-[#FAD4D4] text-[13px] text-[#D94848]"
            >
              {serverError}
            </div>
          )}

          {needsSetup ? (
            <form onSubmit={setupForm.handleSubmit(onSetupSubmit)} className="space-y-4">
              <Field
                label={t('auth.fullName')}
                htmlFor="setup-name"
                required
                error={setupForm.formState.errors.fullName?.message}
              >
                <input
                  id="setup-name"
                  type="text"
                  className={inputClass}
                  {...setupForm.register('fullName')}
                />
              </Field>
              <Field
                label={t('auth.email')}
                htmlFor="setup-email"
                required
                error={setupForm.formState.errors.email?.message}
              >
                <input
                  id="setup-email"
                  type="email"
                  className={inputClass}
                  {...setupForm.register('email')}
                />
              </Field>
              <Field
                label={t('auth.password')}
                htmlFor="setup-password"
                required
                helperText={t('auth.passwordHint')}
                error={setupForm.formState.errors.password?.message}
              >
                <input
                  id="setup-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Choose a strong password"
                  className={inputClass}
                  {...setupForm.register('password')}
                />
              </Field>
              <Button
                type="submit"
                className="w-full mt-2"
                size="lg"
                loading={setupForm.formState.isSubmitting}
              >
                {setupForm.formState.isSubmitting ? t('auth.signingIn') : t('auth.setupAction')}
              </Button>
            </form>
          ) : (
            <form onSubmit={loginForm.handleSubmit(onLoginSubmit)} className="space-y-4">
              <Field
                label={t('auth.email')}
                htmlFor="login-email"
                required
                error={loginForm.formState.errors.email?.message}
              >
                <input
                  id="login-email"
                  type="email"
                  autoComplete="username"
                  className={inputClass}
                  {...loginForm.register('email')}
                />
              </Field>
              <Field
                label={t('auth.password')}
                htmlFor="login-password"
                required
                error={loginForm.formState.errors.password?.message}
              >
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  className={inputClass}
                  {...loginForm.register('password')}
                />
              </Field>
              <Button
                type="submit"
                className="w-full mt-2"
                size="lg"
                loading={loginForm.formState.isSubmitting}
              >
                {loginForm.formState.isSubmitting ? t('auth.signingIn') : t('auth.loginAction')}
              </Button>
            </form>
          )}

          <p className="text-[12px] text-[#64748B] mt-5 pt-4 border-t border-[#E7EBF2]">
            {t('auth.securityNote')}
          </p>
        </Card>
      </main>

      <footer className="text-center text-[12px] text-[#94A3B8]">
        {t('brand.fullName')} · Asia/Dhaka · BDT (৳)
      </footer>
    </div>
  );
}
