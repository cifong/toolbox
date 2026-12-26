import React from "react";

function readSnapshot(key, fallback, validate) {
    try {
        const raw = localStorage.getItem(key);
        const value = raw === null ? fallback : JSON.parse(raw);
        if (!validate(value)) return { raw, value: fallback, error: "Stored data has an unexpected format. It has been preserved." };
        return { raw, value, error: "" };
    } catch {
        return { raw: undefined, value: fallback, error: "Stored data could not be read. It has been preserved." };
    }
}

// Check the last observed value before writing, and refresh on other tabs' changes.
// localStorage has no atomic compare-and-set operation.
export default function useLedgerStorage(key, fallback, validate) {
    const [snapshot, setSnapshot] = React.useState(() => readSnapshot(key, fallback, validate));
    const current = React.useRef(snapshot);
    const publish = React.useCallback(next => {
        current.current = next;
        setSnapshot(next);
    }, []);

    React.useEffect(() => {
        const onStorage = event => {
            if (event.key === key || event.key === null) publish(readSnapshot(key, fallback, validate));
        };
        window.addEventListener("storage", onStorage);
        return () => window.removeEventListener("storage", onStorage);
    }, [key, fallback, validate, publish]);

    const save = next => {
        try {
            const previous = current.current;
            if (previous.error) return false;
            if (localStorage.getItem(key) !== previous.raw) {
                publish(readSnapshot(key, fallback, validate));
                return false;
            }
            if (!validate(next)) return false;
            const raw = next === null ? null : JSON.stringify(next);
            if (raw === null) localStorage.removeItem(key);
            else localStorage.setItem(key, raw);
            publish({ raw, value: next, error: "" });
            return true;
        } catch {
            return false;
        }
    };
    return [snapshot.value, save, snapshot.error];
}
