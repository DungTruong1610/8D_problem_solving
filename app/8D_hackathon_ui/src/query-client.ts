import { QueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';

export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 30_000,
            // Client errors (401, 403, 404, validation) do not get better by retrying.
            retry: (failureCount, error) => {
                const status = isAxiosError(error) ? error.response?.status : undefined;
                if (status && status < 500) return false;
                return failureCount < 1;
            },
            refetchOnWindowFocus: false,
        },
    },
});
