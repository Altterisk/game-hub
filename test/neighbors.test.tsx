// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { UnitNeighbors, swipeDirection } from '../src/neighbors';

afterEach(() => { cleanup(); sessionStorage.clear(); });

describe('swipeDirection', () => {
  it('turns a quick sideways swipe into next or previous', () => {
    expect(swipeDirection(-150, 10, 200, 390)).toBe('next');
    expect(swipeDirection(150, -20, 300, 390)).toBe('prev');
  });
  it('leaves scrolls, taps and slow drags alone', () => {
    expect(swipeDirection(-150, 120, 200, 390)).toBeNull();   // mostly vertical
    expect(swipeDirection(-40, 0, 100, 390)).toBeNull();      // too short
    expect(swipeDirection(-150, 0, 1200, 390)).toBeNull();    // too slow
    expect(swipeDirection(-150, 0, 200, 1366)).toBeNull();    // under a fifth of a wide screen
  });
});

describe('UnitNeighbors buttons', () => {
  const setList = () => sessionStorage.setItem('hub.list.u', JSON.stringify({ ids: ['1', '2', '3'], href: '/units?x=1' }));
  it('shows previous and next by default', () => {
    setList();
    render(<UnitNeighbors listKey="u" id="2" hrefFor={(i) => `/units/${i}`} />);
    expect(screen.getByText(/Previous/)).toBeTruthy();
    expect(screen.getByText('2 / 3')).toBeTruthy();
  });
  it('keeps only the way back and the place with buttons={false}', () => {
    setList();
    const { container } = render(<UnitNeighbors listKey="u" id="2" hrefFor={(i) => `/units/${i}`} buttons={false} swipe />);
    expect(screen.queryByText(/Previous/)).toBeNull();
    expect(screen.queryByText(/Next/)).toBeNull();
    expect(screen.getByText('2 / 3')).toBeTruthy();
    expect(container.querySelector('.hub-neighbors--compact')).toBeTruthy();
  });
});
