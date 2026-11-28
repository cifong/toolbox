import { act, renderHook } from '@testing-library/react';
import { vi } from 'vitest';
import { useStorage } from './customhooks';

beforeEach(() => {
  localStorage.clear();
});

test('loads a saved value and persists updates', () => {
  localStorage.setItem('test-list', JSON.stringify(['saved']));
  const { result } = renderHook(() => useStorage('test-list', []));

  expect(result.current[0]).toEqual(['saved']);

  act(() => result.current[1](['saved', 'new']));

  expect(JSON.parse(localStorage.getItem('test-list'))).toEqual(['saved', 'new']);
});

test('removes a saved value when state is set to null', () => {
  const { result } = renderHook(() => useStorage('test-user', 'visitor'));

  act(() => result.current[1](null));

  expect(localStorage.getItem('test-user')).toBeNull();
});

test('reports malformed JSON and preserves the original value until explicitly updated', () => {
  const malformed = '{"saved":';
  localStorage.setItem('broken-value', malformed);
  const { result } = renderHook(() => useStorage('broken-value', { fallback: true }));

  expect(result.current[0]).toEqual({ fallback: true });
  expect(result.current[2]).toBeInstanceOf(SyntaxError);
  expect(localStorage.getItem('broken-value')).toBe(malformed);

  act(() => result.current[1]({ repaired: true }));

  expect(result.current[2]).toBeNull();
  expect(JSON.parse(localStorage.getItem('broken-value'))).toEqual({ repaired: true });
});

test('reports localStorage write and remove errors without throwing', () => {
  const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('quota exceeded');
  });
  const { result } = renderHook(() => useStorage('write-failure', 'initial'));

  expect(result.current[2]).toHaveProperty('message', 'quota exceeded');
  act(() => result.current[1]('updated'));
  expect(result.current[0]).toBe('updated');
  expect(result.current[2]).toHaveProperty('message', 'quota exceeded');

  setItem.mockRestore();
  const removeItem = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
    throw new Error('remove denied');
  });
  act(() => result.current[1](null));
  expect(result.current[2]).toHaveProperty('message', 'remove denied');
  removeItem.mockRestore();
});
