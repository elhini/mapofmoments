'use client';

import React from 'react';

import { Form } from '@heroui/form';
import { Button } from '@heroui/button';
import { Link } from '@heroui/link';

import type { AuthFormMode } from '@/types/auth';
import { useAuthForm } from '@/hooks/useAuthForm';
import { AuthInput } from '@/components/auth-form/AuthInput';
import { ErrorAlert } from '@/components/error-alert/ErrorAlert';
import { AuthWithGoogle } from '@/components/auth-form/AuthWithGoogle';

interface AuthFormComponentProps {
    mode: AuthFormMode;
    callbackFailed?: boolean;
}

export const AuthForm: React.FC<AuthFormComponentProps> = ({ mode, callbackFailed }) => {
    const {
        formData,
        validationErrors,
        submitErrorText,
        handleChange,
        handleSubmit,
        isSubmitting,
    } = useAuthForm({ mode });

    const submitText = mode === 'login' ? 'Войти' : 'Зарегистрироваться';

    return (
        <Form
            className="animate-fade-in m-5 flex w-80 max-w-3xl flex-col items-center gap-2 rounded-2xl bg-white/70 p-5 text-center shadow-xl backdrop-blur-md sm:p-10 dark:bg-slate-800/70"
            onSubmit={handleSubmit}
            validationErrors={validationErrors}
        >
            <a
                href="/"
                className="mb-6 bg-gradient-to-r from-sky-500 via-cyan-500 to-emerald-500 bg-clip-text text-3xl font-extrabold text-transparent"
            >
                Map of Moments
            </a>

            <AuthInput type="email" value={formData.email} onChange={handleChange} />

            <AuthInput type="password" value={formData.password} onChange={handleChange} />

            <Button
                type="submit"
                color="primary"
                size="lg"
                fullWidth
                isLoading={isSubmitting}
                className="rounded-xl bg-gradient-to-r from-sky-500 via-cyan-500 to-emerald-500 text-white shadow-md"
            >
                {submitText}
            </Button>

            {submitErrorText ? (
                <ErrorAlert title={submitErrorText} />
            ) : callbackFailed ? (
                <ErrorAlert title="Не удалось завершить вход. Попробуйте ещё раз в этом браузере." />
            ) : null}

            <div className="mt-4 w-full text-center text-sm text-gray-600">
                {mode === 'login' ? (
                    <>
                        <div>
                            Нет аккаунта?{' '}
                            <Link href="/register" className="text-sm">
                                Зарегистрироваться
                            </Link>
                        </div>
                        <div className="mt-1">
                            Забыли пароль?{' '}
                            <Link href="/reset-password" className="text-sm">
                                Сбросить
                            </Link>
                        </div>
                    </>
                ) : (
                    <>
                        Уже есть аккаунт?{' '}
                        <Link href="/login" className="text-sm">
                            Войти
                        </Link>
                    </>
                )}
            </div>

            <AuthWithGoogle />
        </Form>
    );
};
