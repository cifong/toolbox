import React from "react";
import { AuthContext } from "context/authContext";

const useAuth = () => React.useContext(AuthContext);

const useStorage = (storageKey, initialValue) => {
    const initialRead = React.useRef(null);
    if (initialRead.current === null) {
        try {
            const storedValue = localStorage.getItem(storageKey);
            initialRead.current = storedValue === null
                ? { value: initialValue, error: null, shouldPersist: true }
                : { value: JSON.parse(storedValue), error: null, shouldPersist: true };
        } catch (error) {
            initialRead.current = { value: initialValue, error, shouldPersist: false };
        }
    }

    const [value, setValue] = React.useState(initialRead.current.value);
    const [error, setError] = React.useState(initialRead.current.error);
    const shouldPersist = React.useRef(initialRead.current.shouldPersist);

    const updateValue = React.useCallback((nextValue) => {
        shouldPersist.current = true;
        setValue(nextValue);
    }, []);

    React.useEffect(() => {
        if (!shouldPersist.current) return;
        try {
            if (value === null) localStorage.removeItem(storageKey);
            else localStorage.setItem(storageKey, JSON.stringify(value));
            setError(null);
        } catch (storageError) {
            setError(storageError);
        }
    }, [value, storageKey]);

    return [value, updateValue, error];
};

export { useAuth, useStorage };
