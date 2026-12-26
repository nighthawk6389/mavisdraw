import { describe, expect, it } from 'vitest';
import { labelDetails, labelName, renamedLabel } from '../labels';

describe('the name in a label', () => {
  it.each([
    // label, name, what's under it
    ['Orders', 'Orders', ''],
    ['Payments\nservice', 'Payments\nservice', ''],
    ['Orders\n• pay\n   • card\nand more', 'Orders', '• pay\n   • card\nand more'],
    ['Orders API\n\n1. pay', 'Orders API', '1. pay'],
    ['• pay', 'pay', '• pay'],
    ['• pay\n• ship', 'pay', '• pay\n• ship'],
    // A step's number is part of what it's called
    ['1. Sign in', '1. Sign in', ''],
    ['1. Sign in\n2. Pay', '1. Sign in', '1. Sign in\n2. Pay'],
    ['2024 plan', '2024 plan', ''],
    ['', '', ''],
  ])('%j is called %j', (label, name, details) => {
    expect(labelName(label)).toBe(name);
    expect(labelDetails(label)).toBe(details);
  });

  it.each([
    ['Orders', 'Sales', 'Sales'],
    ['Orders\n• pay\n• ship', 'Sales', 'Sales\n• pay\n• ship'],
    ['Orders API\n\n1. pay', 'Sales', 'Sales\n\n1. pay'],
    ['Orders\n• pay', 'Orders', 'Orders\n• pay'],
    ['• pay\n• ship', 'Sales', 'Sales\n• pay\n• ship'],
    ['• pay', 'Sales', 'Sales'],
    ['1. Sign in', '1. Log in', '1. Log in'],
    ['', 'Sales', 'Sales'],
  ])('%j renamed to %j is %j', (label, name, renamed) => {
    expect(renamedLabel(label, name)).toBe(renamed);
    expect(labelName(renamed)).toBe(name);
  });
});
