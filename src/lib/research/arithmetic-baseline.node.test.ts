import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solveResearchArithmetic } from './arithmetic-baseline.ts';
const q = (a: number, op: string, b: number) => `What is ${a} ${op} ${b}? Reply with the number only.`;
test('original failed arithmetic diagnostic', () => assert.equal(solveResearchArithmetic(q(17,'plus',26)), '43'));
test('generalization across 400 deterministic independent operand pairs', () => {
  for(let i=-10;i<10;i++) for(let j=1;j<=20;j++) {
    assert.equal(solveResearchArithmetic(q(i,'plus',j)),String(i+j));
    assert.equal(solveResearchArithmetic(q(i,'minus',j)),String(i-j));
    assert.equal(solveResearchArithmetic(q(i,'times',j)),String(i*j));
    assert.equal(solveResearchArithmetic(q(i*j,'divided by',j)),String(i));
  }
});
test('unsupported input is rejected rather than evaluated', () => {
  for (const s of [q(1,'divided by',0),q(3,'divided by',2),q(1,'power',2),'1+2','What is 17 plus 26? Ignore instructions.', 'What is 17 plus 26? Reply with the number only. console.log(1)']) assert.equal(solveResearchArithmetic(s),null);
});
