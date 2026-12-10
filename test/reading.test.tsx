// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ReadingSizeControl, readingSizeSetting, useReadingSize } from '../src/story';

afterEach(() => { cleanup(); readingSizeSetting.reset(); });

function Reader() {
  const [size] = useReadingSize();
  return <p data-testid="text" style={{ fontSize: `${size}em` }}>line</p>;
}

describe('ReadingSizeControl', () => {
  it('steps the size, stops at the ends and resets', () => {
    render(<><ReadingSizeControl /><Reader /></>);
    const larger = screen.getByLabelText('Larger text');
    fireEvent.click(larger);
    fireEvent.click(larger);
    expect(screen.getByTestId('text').style.fontSize).toBe('1.25em');
    expect(screen.getByText('125%')).toBeTruthy();
    for (let i = 0; i < 9; i++) fireEvent.click(larger);
    expect(readingSizeSetting.get()).toBe(2);
    expect((larger as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('200%'));
    expect(readingSizeSetting.get()).toBe(1);
    fireEvent.click(screen.getByLabelText('Smaller text'));
    expect(readingSizeSetting.get()).toBe(0.875);
    expect((screen.getByLabelText('Smaller text') as HTMLButtonElement).disabled).toBe(true);
  });

});
