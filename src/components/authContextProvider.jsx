import React from "react";
import { AuthContext } from "context/authContext";
import {
    Navigate,
    Outlet,
    useNavigate,
    useLocation,
} from 'react-router-dom';
import { useAuth, useStorage } from "hooks/customhooks";
const fakeAuth = (username) =>
    new Promise((resolve) => {
        setTimeout(() => resolve(username), 250);
    });
const AuthProvider = ({ children }) => {
    const [token, setToken, storageError] = useStorage('logininguser', null);
    const navigate = useNavigate();
    const location = useLocation();
    const handleLogin = async (username) => {
        const token = await fakeAuth(username);
        setToken(token);
        const origin = location.state?.from?.pathname || '/dashboard';
        navigate(origin);
    };

    const handleLogout = () => {
        setToken(null);
    };

    const value = {
        token,
        storageError,
        onLogin: handleLogin,
        onLogout: handleLogout,
    };

    return (
        <AuthContext.Provider value={value}>
            {storageError && <p role="alert">登入狀態未能保存。請檢查瀏覽器儲存空間。</p>}
            {children}
        </AuthContext.Provider>
    );
};
const ProtectedRoute = ({ redirectPath = '/login' }) => {
    const { token } = useAuth();
    const location = useLocation();
    if (!token) {
        return <Navigate to={redirectPath} replace state={{ from: location }} />;
    }

    return <Outlet />;
};
export { AuthProvider, ProtectedRoute };
