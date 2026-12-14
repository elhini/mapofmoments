import React from 'react';
import { Button } from '@heroui/button';

export const AuthWithGoogle = () => {
    return (
        <Button
            type="button"
            onPress={() => window.location.assign('/api/auth/google')}
            // like Google colors
            className="mt-4 w-full border-t-red-500 border-r-blue-500 border-b-green-500 border-l-yellow-500 text-gray-600"
            variant="bordered"
            size="lg"
        >
            Войти через Google
        </Button>
    );
};
