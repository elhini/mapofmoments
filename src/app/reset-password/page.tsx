'use client';

import { useState } from 'react';
import { ApiError } from '@/api-client/apiClient';
import { requestPasswordReset } from '@/api-client/auth/authApi';
import { Input } from '@heroui/input';
import { Button } from '@heroui/button';
import { Form } from '@heroui/form';

export default function ResetPasswordPage() {
    const [email, setEmail] = useState('');
    const [status, setStatus] = useState<string | null>(null);
    const [isSending, setIsSending] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        setIsSending(true);
        try {
            await requestPasswordReset(email);
            setStatus('Проверьте почту и откройте ссылку для сброса пароля в этом браузере.');
        } catch (error) {
            const message = error instanceof ApiError && (error.data as { error?: string })?.error;
            setStatus(message || 'Не удалось отправить письмо. Попробуйте ещё раз.');
        } finally {
            setIsSending(false);
        }
    };

    return (
        <Form
            className="animate-fade-in m-5 flex w-80 max-w-3xl flex-col items-center gap-2 rounded-2xl bg-white/70 p-5 text-center shadow-xl backdrop-blur-md sm:p-10 dark:bg-slate-800/70"
            onSubmit={handleSubmit}
        >
            <h2 className="text-foreground mb-3 text-xl">Сброс пароля, шаг 1</h2>

            <Input
                label="Email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
            />

            <Button type="submit" color="primary" size="lg" fullWidth isLoading={isSending}>
                Отправить письмо
            </Button>

            {status && <p className="text-center text-sm text-gray-600">{status}</p>}
        </Form>
    );
}
