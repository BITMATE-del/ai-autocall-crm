/** Database compatibility: legacy duration_minutes=1/3/5 remain minutes.
 * New duration_minutes=30 is reserved for exactly 30 seconds, not 30 minutes.
 * Do not interpret this integer as minutes without this helper.
 */
export function cfdDurationMs(stored:number){
 if(stored===30)return 30000;
 if([1,3,5].includes(stored))return stored*60000;
 throw Error("INVALID_CFD_DURATION");
}
export function cfdDurationLabel(stored:number){
 return stored===30?"30초":stored+"분";
}
