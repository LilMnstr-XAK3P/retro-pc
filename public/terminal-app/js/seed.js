/* Extra system files that make the machine look and behave like a real Ubuntu server:
   a full /etc/passwd + /etc/group, sudoers, login.defs, /etc/skel, shells, and so on. */
'use strict';

window.FS_SEEDS = window.FS_SEEDS || [];
window.FS_SEEDS.push(function seedAccounts(fs, mk, mkfile) {
  const sys = [
    ['root', 0, 0, 'root', '/root', '/bin/bash'], ['daemon', 1, 1, 'daemon', '/usr/sbin', '/usr/sbin/nologin'],
    ['bin', 2, 2, 'bin', '/bin', '/usr/sbin/nologin'], ['sys', 3, 3, 'sys', '/dev', '/usr/sbin/nologin'],
    ['sync', 4, 65534, 'sync', '/bin', '/bin/sync'], ['games', 5, 60, 'games', '/usr/games', '/usr/sbin/nologin'],
    ['man', 6, 12, 'man', '/var/cache/man', '/usr/sbin/nologin'], ['lp', 7, 7, 'lp', '/var/spool/lpd', '/usr/sbin/nologin'],
    ['mail', 8, 8, 'mail', '/var/mail', '/usr/sbin/nologin'], ['news', 9, 9, 'news', '/var/spool/news', '/usr/sbin/nologin'],
    ['uucp', 10, 10, 'uucp', '/var/spool/uucp', '/usr/sbin/nologin'], ['proxy', 13, 13, 'proxy', '/bin', '/usr/sbin/nologin'],
    ['www-data', 33, 33, 'www-data', '/var/www', '/usr/sbin/nologin'], ['backup', 34, 34, 'backup', '/var/backups', '/usr/sbin/nologin'],
    ['list', 38, 38, 'Mailing List Manager', '/var/list', '/usr/sbin/nologin'], ['irc', 39, 39, 'ircd', '/run/ircd', '/usr/sbin/nologin'],
    ['gnats', 41, 41, 'Gnats Bug-Reporting System (admin)', '/var/lib/gnats', '/usr/sbin/nologin'],
    ['nobody', 65534, 65534, 'nobody', '/nonexistent', '/usr/sbin/nologin'],
    ['systemd-network', 100, 102, 'systemd Network Management,,,', '/run/systemd', '/usr/sbin/nologin'],
    ['systemd-resolve', 101, 103, 'systemd Resolver,,,', '/run/systemd', '/usr/sbin/nologin'],
    ['messagebus', 102, 105, '', '/nonexistent', '/usr/sbin/nologin'],
    ['systemd-timesync', 103, 106, 'systemd Time Synchronization,,,', '/run/systemd', '/usr/sbin/nologin'],
    ['syslog', 104, 111, '', '/home/syslog', '/usr/sbin/nologin'],
    ['_apt', 105, 65534, '', '/nonexistent', '/usr/sbin/nologin'],
    ['uuidd', 106, 112, '', '/run/uuidd', '/usr/sbin/nologin'],
    ['tcpdump', 107, 113, '', '/nonexistent', '/usr/sbin/nologin'],
    ['sshd', 108, 65534, '', '/run/sshd', '/usr/sbin/nologin'],
    ['student', 1000, 1000, 'Student,,,', '/home/student', '/bin/bash'],
  ];
  fs.lookup('/etc/passwd').content = sys.map(u => `${u[0]}:x:${u[1]}:${u[2]}:${u[3]}:${u[4]}:${u[5]}`).join('\n') + '\n';

  const groups = [
    ['root', 0, ''], ['daemon', 1, ''], ['bin', 2, ''], ['sys', 3, ''], ['adm', 4, 'student,syslog'], ['tty', 5, ''],
    ['disk', 6, ''], ['lp', 7, ''], ['mail', 8, ''], ['news', 9, ''], ['uucp', 10, ''], ['man', 12, ''], ['proxy', 13, ''],
    ['kmem', 15, ''], ['dialout', 20, ''], ['fax', 21, ''], ['voice', 22, ''], ['cdrom', 24, 'student'], ['floppy', 25, ''],
    ['tape', 26, ''], ['sudo', 27, 'student'], ['audio', 29, ''], ['dip', 30, 'student'], ['www-data', 33, ''],
    ['backup', 34, ''], ['operator', 37, ''], ['list', 38, ''], ['irc', 39, ''], ['src', 40, ''], ['gnats', 41, ''],
    ['shadow', 42, ''], ['utmp', 43, ''], ['video', 44, ''], ['sasl', 45, ''], ['plugdev', 46, 'student'], ['staff', 50, ''],
    ['games', 60, ''], ['users', 100, ''], ['nogroup', 65534, ''], ['systemd-journal', 101, ''], ['systemd-network', 102, ''],
    ['systemd-resolve', 103, ''], ['crontab', 104, ''], ['messagebus', 105, ''], ['systemd-timesync', 106, ''],
    ['input', 107, ''], ['sgx', 108, ''], ['kvm', 109, ''], ['render', 110, ''], ['syslog', 111, ''], ['uuidd', 112, ''],
    ['tcpdump', 113, ''], ['ssh', 114, ''], ['student', 1000, ''],
  ];
  fs.lookup('/etc/group').content = groups.map(g => `${g[0]}:x:${g[1]}:${g[2]}`).join('\n') + '\n';
  mkfile('/etc/gshadow', groups.map(g => `${g[0]}:*::${g[2]}`).join('\n') + '\n', { mode: 0o640, group: 'shadow' });

  const H = (pw) => Acct.hashPassword(pw);
  const days = Math.floor(Date.now() / 86400000) - 120;
  const sh = sys.map(u => {
    const hash = u[0] === 'student' ? H('student') : u[0] === 'root' ? H('root') : '*';
    return `${u[0]}:${hash}:${u[0] === 'student' || u[0] === 'root' ? days : 19000}:0:99999:7:::`;
  }).join('\n') + '\n';
  const shadow = fs.lookup('/etc/shadow');
  shadow.content = sh; shadow.mode = 0o640; shadow.group = 'shadow';

  mkfile('/etc/sudoers',
    '#\n# This file MUST be edited with the \'visudo\' command as root.\n#\n# Please consider adding local content in /etc/sudoers.d/ instead of\n# directly modifying this file.\n#\n# See the man page for details on how to write a sudoers file.\n#\n' +
    'Defaults\tenv_reset\nDefaults\tmail_badpass\nDefaults\tsecure_path="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin"\nDefaults\tuse_pty\n\n' +
    '# User privilege specification\nroot\tALL=(ALL:ALL) ALL\n\n# Members of the admin group may gain root privileges\n%admin ALL=(ALL) ALL\n\n# Allow members of group sudo to execute any command\n%sudo\tALL=(ALL:ALL) ALL\n\n' +
    '# See sudoers(5) for more information on "@include" directives:\n\n@includedir /etc/sudoers.d\n', { mode: 0o440, owner: 'root', group: 'root' });
  mk('/etc/sudoers.d', { mode: 0o750 });
  mkfile('/etc/sudoers.d/README',
    '#\n# As of Debian version 1.7.2p1-1, the default /etc/sudoers file created on\n# installation of the package now includes the directive:\n#\n# \t#includedir /etc/sudoers.d\n#\n# This will cause sudo to read and parse any files in the /etc/sudoers.d\n# directory that do not end in \'~\' or contain a \'.\' character.\n#\n# Note that there must be at least one file in the sudoers.d directory (this\n# one will do).\n#\n# Note also, that because sudoers contents can vary widely, no attempt is\n# made to add this directive to existing sudoers files on upgrade.  Feel free\n# to add the above directive to the end of your /etc/sudoers file to enable\n# this functionality for existing installations if you wish!\n#\n# Finally, please note that using the visudo command is the recommended way\n# to update sudoers content, since it protects against many failure modes.\n# See the man page for details.\n', { mode: 0o440 });

  mkfile('/etc/shells', '# /etc/shells: valid login shells\n/bin/sh\n/bin/bash\n/usr/bin/bash\n/bin/rbash\n/usr/bin/rbash\n/usr/bin/sh\n/bin/dash\n/usr/bin/dash\n');
  mkfile('/etc/login.defs',
    '# /etc/login.defs - Configuration control definitions for the login package.\nMAIL_DIR\t\t/var/mail\nFAILLOG_ENAB\t\tyes\nLOG_UNKFAIL_ENAB\tno\nLOG_OK_LOGINS\t\tno\nSYSLOG_SU_ENAB\t\tyes\nSYSLOG_SG_ENAB\t\tyes\nFTMP_FILE\t/var/log/btmp\nSU_NAME\t\tsu\nHUSHLOGIN_FILE\t.hushlogin\nENV_SUPATH\tPATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin\nENV_PATH\tPATH=/usr/local/bin:/usr/bin:/bin:/usr/local/games:/usr/games\nTTYGROUP\ttty\nTTYPERM\t\t0600\nERASECHAR\t0177\nKILLCHAR\t025\nUMASK\t\t022\nPASS_MAX_DAYS\t99999\nPASS_MIN_DAYS\t0\nPASS_WARN_AGE\t7\nUID_MIN\t\t\t 1000\nUID_MAX\t\t\t60000\nSYS_UID_MIN\t\t  100\nSYS_UID_MAX\t\t  999\nGID_MIN\t\t\t 1000\nGID_MAX\t\t\t60000\nSYS_GID_MIN\t\t  100\nSYS_GID_MAX\t\t  999\nLOGIN_RETRIES\t\t5\nLOGIN_TIMEOUT\t\t60\nCHFN_RESTRICT\t\trwh\nDEFAULT_HOME\tyes\nUSERGROUPS_ENAB yes\nENCRYPT_METHOD YESCRYPT\n');
  mkfile('/etc/default/useradd', '# Default values for useradd(8)\nGROUP=100\nHOME=/home\nINACTIVE=-1\nEXPIRE=\nSHELL=/bin/sh\nSKEL=/etc/skel\nCREATE_MAIL_SPOOL=no\n');
  mkfile('/etc/adduser.conf', '# /etc/adduser.conf: `adduser\' configuration.\nDSHELL=/bin/bash\nDHOME=/home\nGROUPHOMES=no\nLETTERHOMES=no\nSKEL=/etc/skel\nFIRST_SYSTEM_UID=100\nLAST_SYSTEM_UID=999\nFIRST_UID=1000\nLAST_UID=59999\nUSERGROUPS=yes\nUSERS_GID=100\nDIR_MODE=0750\nSETGID_HOME=no\nQUOTAUSER=""\n');

  mk('/etc/skel');
  const bashrc = fs.lookup('/home/student/.bashrc').content;
  mkfile('/etc/skel/.bashrc', bashrc);
  mkfile('/etc/skel/.profile', fs.lookup('/home/student/.profile').content);
  mkfile('/etc/skel/.bash_logout', '# ~/.bash_logout: executed by bash(1) when login shell exits.\n');
  mkfile('/home/student/.bash_logout', '# ~/.bash_logout: executed by bash(1) when login shell exits.\n', { owner: 'student', group: 'student' });
  mk('/var/mail', { mode: 0o2775, group: 'mail' });
  mk('/run/user/1000', { mode: 0o700, owner: 'student', group: 'student' });
  mk('/var/backups'); mk('/var/spool'); mk('/var/lib'); mk('/var/cache');
});
