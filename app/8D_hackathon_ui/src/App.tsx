import { Component, lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Toaster } from 'sonner';
import { Button } from '@cnma/react-ui';
import { Layout } from '@/components/layout';
import { Loading } from '@/components/ui';
import { WalkthroughProvider } from '@/components/walkthrough';
import { AuthProvider, useAuth } from '@/lib/auth';
import { getInitialFLPRoute, useFLPSyncDirect } from '@/lib/flpsync';
import { LoginPage } from '@/pages/login';

const Dashboard = lazy(() => import('@/pages/dashboard'));
const IncidentList = lazy(() => import('@/pages/incidents/list'));
const IncidentNew = lazy(() => import('@/pages/incidents/new'));
const IncidentDetail = lazy(() => import('@/pages/incidents/detail'));
const EightDList = lazy(() => import('@/pages/eightd/list'));
const EightDDetail = lazy(() => import('@/pages/eightd/detail'));
const LibraryPage = lazy(() => import('@/pages/library'));
const EquipmentPage = lazy(() => import('@/pages/equipment'));
const AiConfig = lazy(() => import('@/pages/ai-config'));
const AccountPage = lazy(() => import('@/pages/account'));
const UsersPage = lazy(() => import('@/pages/users'));
const Guide = lazy(() => import('@/pages/guide'));

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    render() {
        if (!this.state.failed) return this.props.children;
        return (
            <div role="alert" className="mx-auto max-w-md p-8 text-center">
                <h1 className="text-lg font-semibold">Màn hình gặp lỗi</h1>
                <p className="mt-1 text-sm text-muted-foreground">Tải lại trang. Nếu vẫn lỗi, báo cho quản trị hệ thống.</p>
                <Button type="button" className="mt-3" onClick={() => window.location.reload()}>Tải lại trang</Button>
            </div>
        );
    }
}

/** Keeps the BTP Work Zone shell URL in step when the app runs inside it. */
function ShellSync() {
    useFLPSyncDirect();
    const navigate = useNavigate();
    const done = useRef(false);
    useEffect(() => {
        if (done.current) return;
        done.current = true;
        const route = getInitialFLPRoute();
        if (route && route !== '/') navigate(route, { replace: true });
    }, [navigate]);
    return null;
}

function Protected() {
    const { user } = useAuth();
    const { pathname, search } = useLocation();
    if (!user) return <Navigate to="/login" replace state={{ from: pathname + search }} />;
    return <WalkthroughProvider><Layout /></WalkthroughProvider>;
}

export default function App() {
    return (
        <HashRouter>
            <AuthProvider>
                <ShellSync />
                <ErrorBoundary>
                    <Suspense fallback={<Loading />}>
                        <Routes>
                            <Route path="/login" element={<LoginPage />} />
                            <Route element={<Protected />}>
                                <Route path="/" element={<Navigate to="/8d" replace />} />
                                <Route path="/dashboard" element={<Dashboard />} />
                                <Route path="/incidents" element={<IncidentList />} />
                                <Route path="/incidents/new" element={<IncidentNew />} />
                                <Route path="/incidents/:id" element={<IncidentDetail />} />
                                <Route path="/8d" element={<EightDList />} />
                                <Route path="/8d/:id" element={<EightDDetail />} />
                                <Route path="/library" element={<LibraryPage />} />
                                <Route path="/equipment" element={<EquipmentPage />} />
                                <Route path="/ai-config" element={<AiConfig />} />
                                <Route path="/account" element={<AccountPage />} />
                                <Route path="/users" element={<UsersPage />} />
                                <Route path="/guide" element={<Guide />} />
                                <Route path="*" element={<Navigate to="/" replace />} />
                            </Route>
                        </Routes>
                    </Suspense>
                </ErrorBoundary>
                <Toaster richColors closeButton toastOptions={{ closeButtonAriaLabel: 'Đóng thông báo' }} containerAriaLabel="Thông báo" />
            </AuthProvider>
        </HashRouter>
    );
}
