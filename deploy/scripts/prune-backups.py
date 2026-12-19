#!/usr/bin/env python3
import datetime,re,shutil,sys
from pathlib import Path
cutoff=datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(days=28)
def prune(root,archives=False):
    if not root.is_dir() or root.is_symlink(): raise RuntimeError('Invalid backup directory')
    pattern=r'backup-(\d{8}T\d{6}Z)-[A-Za-z0-9-]+'+(r'\.tar\.gz' if archives else '')
    for p in root.iterdir():
        match=re.fullmatch(pattern,p.name)
        if not match or p.is_symlink(): continue
        at=datetime.datetime.strptime(match[1],'%Y%m%dT%H%M%SZ').replace(tzinfo=datetime.timezone.utc)
        if at>=cutoff: continue
        if archives and p.is_file():
            p.unlink()
            checksum=p.with_name(p.name+'.sha256')
            if checksum.is_file() and not checksum.is_symlink(): checksum.unlink()
        elif not archives and p.is_dir(): shutil.rmtree(p)
        else: continue
        print('Expired backup removed: '+p.name)
mode=sys.argv[1]
if mode=='local': prune(Path('/var/backups/svog-gastro'))
elif mode=='sd': prune(Path('database/backups'))
elif mode=='usb': prune(Path('backups'),True)
else: raise RuntimeError('Invalid retention target')
