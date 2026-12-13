import {readFileSync,lstatSync} from 'node:fs';
import {hostname} from 'node:os';
import {pathToFileURL} from 'node:url';
export function assessStorage(report,approval,host){
 const n=report?.nvme_smart_health_information_log;
 if(!n||['critical_warning','available_spare','available_spare_threshold','media_errors'].some(k=>!Number.isSafeInteger(n[k])||n[k]<0))throw Error('Incomplete SMART report');
 if(report.smart_status?.passed===true&&n.critical_warning===0&&n.available_spare>=n.available_spare_threshold&&n.media_errors===0)return 'healthy';
 if(!approval||approval.version!==1||approval.authorized!==true||typeof approval.approvedBy!=='string'||!approval.approvedBy.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(approval.approvedOn)||approval.hostname!==host||approval.device!=='/dev/nvme0'||typeof approval.serialNumber!=='string'||!approval.serialNumber||approval.serialNumber!==report.serial_number||typeof approval.modelNumber!=='string'||!approval.modelNumber||approval.modelNumber!==report.model_name)throw Error('Critical SMART condition without matching written authorization');
 // Only the specifically approved low-spare warning is eligible. Other warning bits remain fatal.
 if(approval.criticalWarning!==1||n.critical_warning!==1||report.smart_status?.passed!==false||!Number.isSafeInteger(approval.minimumAvailableSpare)||approval.minimumAvailableSpare<1||approval.minimumAvailableSpare>100||!Number.isSafeInteger(approval.maximumMediaErrors)||approval.maximumMediaErrors<0||!Number.isSafeInteger(approval.availableSpareThreshold)||approval.availableSpareThreshold<0||n.available_spare<approval.minimumAvailableSpare||n.available_spare_threshold!==approval.availableSpareThreshold||n.media_errors>approval.maximumMediaErrors)throw Error('SMART values exceed the specifically approved baseline');
 return 'approved-exception';
}
export function readApproval(path='/etc/svog/storage-approval.json'){
 let stat;try{stat=lstatSync(path);}catch(error){if(error.code==='ENOENT')return null;throw error;}
 if(!stat.isFile()||stat.isSymbolicLink()||stat.uid!==0||(stat.mode&0o777)!==0o600)throw Error('Storage authorization must be a root-owned regular file with mode 0600');
 return JSON.parse(readFileSync(path,'utf8'));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const report=JSON.parse(readFileSync(process.argv[2],'utf8'));const result=assessStorage(report,readApproval(),hostname());if(result==='approved-exception')console.error('SVOG WARNING: documented SSD exception active; SMART FAILED remains. Degradation still blocks startup.');}
 catch(error){console.error('SVOG: '+error.message);process.exitCode=1;}
}
