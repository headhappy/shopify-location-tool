// Physical roll size is a browser preference, not a property of the queued label.
export const LABEL_SIZE_KEY='headhappy.label-station.paper-width.v1';
export function labelSizeSpec(value){
 const width=String(value)==='50'?50:40;
 return {width,height:25,name:width+' × 25 mm',safeWidth:width-5,locationTextWidth:width-3.2,qrTextWidth:width===50?27:18};
}
export function readLabelWidth(storage){
 try{return labelSizeSpec((storage??globalThis.localStorage).getItem(LABEL_SIZE_KEY)).width;}catch{return 40;}
}
export function writeLabelWidth(value,storage){
 const width=labelSizeSpec(value).width;
 try{(storage??globalThis.localStorage).setItem(LABEL_SIZE_KEY,String(width));}catch{}
 return width;
}
export function pageSizeRule(value){
 const {width,height}=labelSizeSpec(value);
 return '@page { size: '+width+'mm '+height+'mm; margin: 0; }';
}
