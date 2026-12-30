import test from 'node:test';
import assert from 'node:assert/strict';
import { constantTimes, frameAt, seekTime, timecode, presentationTimes } from '../src/timing.js';

test('variable-rate samples and B frames use presentation order',()=>{
  const pts=presentationTimes([0,.16,.04,.08,.08,.33,-.09,NaN],.4);
  assert.deepEqual(pts,[0,.04,.08,.16,.33]);
  assert.equal(frameAt(pts,.15),2);
  assert.equal(frameAt(pts,.16),3);
  assert.equal(frameAt(pts,2),4);
  assert.equal(frameAt(pts,-1),0);
  for(let i=0;i<pts.length;i++)assert.equal(frameAt(pts,seekTime(pts,i,.4)),i);
});
test('60, 120 and 240 fps recordings retain all frames',()=>{
  for (const rate of [60,120,240]){
    const pts=constantTimes(6,rate);
    assert.equal(pts.length,rate*6);
    for(let i=0;i<pts.length;i++)assert.equal(frameAt(pts,seekTime(pts,i,6)),i);
    assert.ok(seekTime(pts,pts.length-1,6)<6);
  }
});
test('invalid metadata triggers estimated timing',()=>{
  assert.equal(presentationTimes([],4),null);
  assert.equal(presentationTimes([0,.025,.05],12),null);
});
test('sample timecodes round across minute boundaries',()=>{
  assert.equal(timecode(163/60),'00:02.717');
  assert.equal(timecode(59.9996),'01:00.000');
  assert.equal(timecode(76.123,0),'01:16');
});
