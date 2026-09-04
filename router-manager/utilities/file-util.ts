
import fs from 'fs/promises';
import path from 'path';


export  async function atomicWrite(dest:string,bytes:Buffer):Promise<void>{
    await fs.mkdir(path.dirname(dest),{recursive:true});
    const temp = `${dest}.${process.pid}.tmp`;
    const fh = await fs.open(temp,'w');
    try{
        await fh.writeFile(bytes);
        await fh.sync();
    }finally{
        await fh.close();
    }
    await fs.rename(temp,dest);
}
