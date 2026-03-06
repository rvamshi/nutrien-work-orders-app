/** @jest-environment node */
import { AppEventBus, Events } from '../utils/eventBus';

afterEach(() => {
  AppEventBus.clear();
});

describe('TypedEventBus – on() / emit()', () => {
  it('calls a registered listener when the event is emitted', () => {
    const fn = jest.fn();
    AppEventBus.on(Events.WORK_ORDERS_CHANGED, fn);
    AppEventBus.emit(Events.WORK_ORDERS_CHANGED);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('calls all registered listeners', () => {
    const fn1 = jest.fn();
    const fn2 = jest.fn();
    AppEventBus.on(Events.WORK_ORDERS_CHANGED, fn1);
    AppEventBus.on(Events.WORK_ORDERS_CHANGED, fn2);
    AppEventBus.emit(Events.WORK_ORDERS_CHANGED);
    expect(fn1).toHaveBeenCalledTimes(1);
    expect(fn2).toHaveBeenCalledTimes(1);
  });

  it('does not call a listener for a different event', () => {
    const fn = jest.fn();
    AppEventBus.on('other:event', fn);
    AppEventBus.emit(Events.WORK_ORDERS_CHANGED);
    expect(fn).not.toHaveBeenCalled();
  });

  it('does not call listener after unsubscribe', () => {
    const fn = jest.fn();
    const unsub = AppEventBus.on(Events.WORK_ORDERS_CHANGED, fn);
    unsub();
    AppEventBus.emit(Events.WORK_ORDERS_CHANGED);
    expect(fn).not.toHaveBeenCalled();
  });

  it('does not throw when emitting with no listeners', () => {
    expect(() => AppEventBus.emit(Events.WORK_ORDERS_CHANGED)).not.toThrow();
  });

  it('continues calling other listeners even if one throws', () => {
    // Suppress the expected console.error logged by the eventBus error-isolation path
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const broken = jest.fn(() => { throw new Error('boom'); });
      const good   = jest.fn();
      AppEventBus.on(Events.WORK_ORDERS_CHANGED, broken);
      AppEventBus.on(Events.WORK_ORDERS_CHANGED, good);
      expect(() => AppEventBus.emit(Events.WORK_ORDERS_CHANGED)).not.toThrow();
      expect(good).toHaveBeenCalledTimes(1);
    } finally {
      consoleSpy.mockRestore();
    }
  });
});

describe('TypedEventBus – clear()', () => {
  it('removes all listeners for a specific event', () => {
    const fn = jest.fn();
    AppEventBus.on(Events.WORK_ORDERS_CHANGED, fn);
    AppEventBus.clear(Events.WORK_ORDERS_CHANGED);
    AppEventBus.emit(Events.WORK_ORDERS_CHANGED);
    expect(fn).not.toHaveBeenCalled();
  });

  it('removes all listeners when called with no argument', () => {
    const fn1 = jest.fn();
    const fn2 = jest.fn();
    AppEventBus.on(Events.WORK_ORDERS_CHANGED, fn1);
    AppEventBus.on('other:event', fn2);
    AppEventBus.clear();
    AppEventBus.emit(Events.WORK_ORDERS_CHANGED);
    AppEventBus.emit('other:event');
    expect(fn1).not.toHaveBeenCalled();
    expect(fn2).not.toHaveBeenCalled();
  });
});
