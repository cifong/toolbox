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

    const isCurrent = expected => {
        try {
            if (current.current.error) return false;
            if (localStorage.getItem(key) === current.current.raw) {
                return expected === undefined || JSON.stringify(current.current.value) === JSON.stringify(expected);
            }
            publish(readSnapshot(key, fallback, validate));
        } catch {
            // The current value could not be verified.
        }
        return false;
    };

    const save = next => {
        try {
            const previous = current.current;
            if (previous.error) return { ok: false, reason: "unavailable" };
            if (localStorage.getItem(key) !== previous.raw) {
                publish(readSnapshot(key, fallback, validate));
                return { ok: false, reason: "changed" };
            }
            if (!validate(next)) return { ok: false, reason: "invalid" };
            const raw = next === null ? null : JSON.stringify(next);
            try {
                if (raw === null) localStorage.removeItem(key);
                else localStorage.setItem(key, raw);
            } catch {
                // A failed write can coincide with another tab changing the value.
                if (localStorage.getItem(key) !== previous.raw) {
                    publish(readSnapshot(key, fallback, validate));
                    return { ok: false, reason: "changed" };
                }
                return { ok: false, reason: "write-failed" };
            }
            publish({ raw, value: next, error: "" });
            return { ok: true };
        } catch {
            return { ok: false, reason: "unavailable" };
        }
    };
    return [snapshot.value, save, snapshot.error, isCurrent];
}
