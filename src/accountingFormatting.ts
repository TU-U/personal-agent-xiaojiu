export function formatAccountingCents(value:bigint|number|string){
 const cents=typeof value==='number'?BigInt(Math.trunc(value)):BigInt(value);
 const negative=cents<0n,absolute=negative?-cents:cents;
 const whole=(absolute/100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,',');
 const fraction=String(absolute%100n).padStart(2,'0');
 return `${negative?'-':''}¥${whole}.${fraction}`;
}
