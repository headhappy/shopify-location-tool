import test from 'node:test';
import assert from 'node:assert/strict';
import {labelSizeSpec,pageSizeRule,readLabelWidth,writeLabelWidth,LABEL_SIZE_KEY} from '../public/label-size.js';
import {locationTextLayout,locationQrPayload} from '../public/label-location-layout.js';
test('both rolls have exact page dimensions and safe width',()=>{
 for(const w of [40,50]){
  const s=labelSizeSpec(w);
  assert.equal(s.width,w);assert.equal(s.height,25);assert.equal(s.safeWidth,w-5);
  assert.equal(pageSizeRule(w),'@page { size: '+w+'mm 25mm; margin: 0; }');
 }
 assert.equal(labelSizeSpec('bogus').width,40);
});
test('size preference is separate from queue and survives reload',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 assert.equal(readLabelWidth(storage),40);writeLabelWidth(50,storage);
 assert.equal(map.get(LABEL_SIZE_KEY),'50');assert.equal(readLabelWidth(storage),50);
 writeLabelWidth(40,storage);assert.equal(readLabelWidth(storage),40);
});
test('wider location layouts preserve exact shelf and bin code',()=>{
 for(const loc of ['BLUE 2 BIN 1','BLUE 2 BIN 14','BLUE 2 BIN 001','UPSTAIRS STOCKROOM BLUE SHELF BIN 1400']){
  for(const width of [40,50]){
   const s=labelSizeSpec(width);
   for(const fit of [s.locationTextWidth,s.qrTextWidth]){
    assert.equal(locationTextLayout(loc,fit).lines.join(' '),loc);
    assert.equal(locationQrPayload(loc),loc);
   }
  }
 }
});
