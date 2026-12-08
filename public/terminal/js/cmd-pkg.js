/* Packages: a small Debian/Ubuntu package database, dpkg, apt, apt-get, apt-cache, apt-mark,
   apt-file, add-apt-repository, and "command not found, but can be installed" for tools whose
   package is not installed. Installing really creates the files (and systemd units) of the package. */
'use strict';

window.PKGS = [];
(function () {
  const MAINT = 'Ubuntu Developers <ubuntu-devel-discuss@lists.ubuntu.com>';
  const add = (name, ver, desc, o = {}) => window.PKGS.push({
    name, ver, desc, section: o.section || 'misc', prio: o.prio || 'optional', size: o.size || 300, dl: o.dl || Math.max(20, Math.round((o.size || 300) / 3)),
    repo: o.repo || 'main', depends: o.depends || [], base: !!o.base, auto: !!o.auto, bins: o.bins || [], files: o.files || [], conf: o.conf || [], units: o.units || [],
    newVer: o.newVer || null, suggests: o.suggests || [], long: o.long || desc, maint: o.maint || MAINT, home: o.home || '', essential: !!o.essential, arch: o.arch || 'amd64', held: false,
  });
  const B = { base: true };
  // ---------- installed on a fresh server ----------
  add('base-files', '12ubuntu4.6', 'Debian base system miscellaneous files', { ...B, section: 'admin', prio: 'required', essential: true, size: 392, files: ['/etc/os-release', '/etc/issue', '/etc/lsb-release'] });
  add('bash', '5.1-6ubuntu1', 'GNU Bourne Again SHell', { ...B, section: 'shells', prio: 'required', essential: true, size: 1864, bins: ['bash', 'rbash'], files: ['/etc/bash.bashrc', '/etc/skel/.bashrc'], conf: ['/etc/bash.bashrc'], depends: ['base-files'], home: 'http://tiswww.case.edu/php/chet/bash/bashtop.html' });
  add('dash', '0.5.11+git20210903+057cd650a4ed-3build1', 'POSIX-compliant shell', { ...B, section: 'shells', prio: 'required', essential: true, size: 244, bins: ['dash', 'sh'] });
  add('coreutils', '8.32-4.1ubuntu1', 'GNU core utilities', { ...B, section: 'utils', prio: 'required', essential: true, size: 7436, bins: ['ls', 'cp', 'mv', 'rm', 'cat', 'chmod', 'chown', 'chgrp', 'mkdir', 'rmdir', 'ln', 'touch', 'head', 'tail', 'sort', 'uniq', 'cut', 'tr', 'wc', 'date', 'id', 'whoami', 'echo', 'printf', 'sleep', 'df', 'du', 'nice', 'sha1sum', 'sha256sum', 'md5sum', 'seq', 'yes', 'tee', 'env', 'basename', 'dirname', 'stat', 'sync', 'uname', 'tty', 'true', 'false', 'test', 'readlink', 'realpath', 'timeout', 'nohup', 'groups', 'who', 'users', 'install', 'mktemp', 'shuf', 'tac', 'expr', 'od', 'paste', 'comm', 'fold', 'cmp'], home: 'http://gnu.org/software/coreutils', long: 'This package contains the basic file, shell and text manipulation utilities which are expected to exist on every operating system.' });
  add('util-linux', '2.37.2-4ubuntu3.4', 'miscellaneous system utilities', { ...B, section: 'utils', prio: 'required', essential: true, size: 3364, bins: ['mount', 'umount', 'lsblk', 'fdisk', 'swapon', 'swapoff', 'mkswap', 'findmnt', 'dmesg', 'rename', 'kill', 'logger', 'getopt', 'lscpu', 'blkid', 'fallocate', 'flock', 'mcookie', 'hexdump', 'cal', 'script', 'renice', 'su', 'wall'] });
  add('procps', '2:3.3.17-6ubuntu2', '/proc file system utilities', { ...B, section: 'admin', prio: 'important', size: 1055, bins: ['ps', 'top', 'free', 'uptime', 'pgrep', 'pkill', 'kill', 'watch', 'vmstat', 'w', 'sysctl'] });
  add('grep', '3.7-1build1', 'GNU grep, egrep and fgrep', { ...B, section: 'utils', prio: 'required', essential: true, size: 468, bins: ['grep', 'egrep', 'fgrep'] });
  add('sed', '4.8-1ubuntu2', 'GNU stream editor for filtering/transforming text', { ...B, section: 'utils', prio: 'required', essential: true, size: 311, bins: ['sed'] });
  add('gawk', '1:5.1.0-1ubuntu0.1', 'GNU awk, a pattern scanning and processing language', { ...B, section: 'interpreters', size: 2918, bins: ['awk', 'gawk'] });
  add('findutils', '4.8.0-1ubuntu3', 'utilities for finding files--find, xargs', { ...B, section: 'utils', prio: 'required', essential: true, size: 1654, bins: ['find', 'xargs', 'locate'] });
  add('tar', '1.34+dfsg-1ubuntu0.1.22.04.2', 'GNU version of the tar archiving utility', { ...B, section: 'utils', prio: 'required', essential: true, size: 1000, bins: ['tar'] });
  add('gzip', '1.10-4ubuntu4.1', 'GNU compression utilities', { ...B, section: 'utils', prio: 'required', essential: true, size: 241, bins: ['gzip', 'gunzip', 'zcat'] });
  add('bzip2', '1.0.8-5build1', 'high-quality block-sorting file compressor - utilities', { ...B, section: 'utils', size: 107, bins: ['bzip2', 'bunzip2'] });
  add('xz-utils', '5.2.5-2ubuntu1', 'XZ-format compression utilities', { ...B, section: 'utils', size: 1196, bins: ['xz', 'unxz'] });
  add('zip', '3.0-12build2', 'Archiver for .zip files', { ...B, section: 'utils', size: 616, bins: ['zip'] });
  add('unzip', '6.0-26ubuntu3.2', 'De-archiver for .zip files', { ...B, section: 'utils', size: 380, bins: ['unzip'] });
  add('diffutils', '1:3.8-0ubuntu2', 'File comparison utilities', { ...B, section: 'utils', prio: 'required', essential: true, size: 1225, bins: ['diff', 'cmp', 'diff3', 'sdiff'] });
  add('less', '590-1ubuntu0.22.04.3', 'pager program similar to more', { ...B, section: 'text', prio: 'important', size: 348, bins: ['less'] });
  add('nano', '6.2-1', 'small, friendly text editor inspired by Pico', { ...B, section: 'editors', prio: 'important', size: 836, bins: ['nano', 'pico'], conf: ['/etc/nanorc'] });
  add('vim-tiny', '2:8.2.3995-1ubuntu2.17', 'Vi IMproved - enhanced vi editor - compact version', { ...B, section: 'editors', prio: 'important', size: 1494, bins: ['vi'] });
  add('man-db', '2.10.2-1', 'tools for reading manual pages', { ...B, section: 'doc', prio: 'standard', size: 2331, bins: ['man', 'whatis', 'apropos', 'mandb'] });
  add('file', '1:5.41-3ubuntu0.1', 'Recognize the type of data in a file using "magic" numbers', { ...B, section: 'utils', prio: 'standard', size: 63, bins: ['file'] });
  add('passwd', '1:4.8.1-2ubuntu2.2', 'change and administer password and group data', { ...B, section: 'admin', prio: 'required', essential: true, size: 2788, bins: ['passwd', 'chage', 'chsh', 'chfn', 'useradd', 'userdel', 'usermod', 'groupadd', 'groupdel', 'groupmod', 'gpasswd', 'newgrp', 'chpasswd'], conf: ['/etc/login.defs'] });
  add('login', '1:4.8.1-2ubuntu2.2', 'system login tools', { ...B, section: 'admin', prio: 'required', essential: true, size: 1056, bins: ['login', 'su'] });
  add('adduser', '3.118ubuntu5', 'add and remove users and groups', { ...B, section: 'admin', prio: 'important', size: 624, bins: ['adduser', 'addgroup', 'deluser', 'delgroup'], conf: ['/etc/adduser.conf'] });
  add('sudo', '1.9.9-1ubuntu2.4', 'Provide limited super user privileges to specific users', { ...B, section: 'admin', prio: 'optional', size: 2245, bins: ['sudo', 'visudo', 'sudoedit'], conf: ['/etc/sudoers'] });
  add('hostname', '3.23ubuntu2', 'utility to set/show the host name or domain name', { ...B, section: 'admin', prio: 'required', size: 60, bins: ['hostname'] });
  add('cron', '3.0pl1-137ubuntu3', 'process scheduling daemon', { ...B, section: 'admin', prio: 'important', size: 245, bins: ['cron', 'crontab'], units: ['cron.service'], conf: ['/etc/crontab'], depends: ['logrotate'] });
  add('at', '3.2.5-1ubuntu1', 'Delayed job execution and batch processing', { ...B, section: 'admin', size: 125, bins: ['at', 'atq', 'atrm', 'batch'], units: ['atd.service'] });
  add('logrotate', '3.19.0-1ubuntu1.1', 'Log rotation utility', { ...B, section: 'admin', size: 100, bins: ['logrotate'], conf: ['/etc/logrotate.conf'] });
  add('rsyslog', '8.2112.0-2ubuntu2.2', 'reliable system and kernel logging daemon', { ...B, section: 'admin', size: 2078, bins: ['rsyslogd'], units: ['rsyslog.service'], conf: ['/etc/rsyslog.conf'] });
  add('systemd', '249.11-0ubuntu3.12', 'system and service manager', { ...B, section: 'admin', prio: 'important', size: 13312, bins: ['systemctl', 'journalctl', 'systemd-analyze', 'timedatectl', 'hostnamectl', 'loginctl', 'systemd-tmpfiles'], newVer: '249.11-0ubuntu3.16', files: ['/lib/systemd/system/multi-user.target'] });
  add('systemd-timesyncd', '249.11-0ubuntu3.12', 'minimalistic service to synchronize local time with NTP servers', { ...B, section: 'admin', size: 160, units: ['systemd-timesyncd.service'], newVer: '249.11-0ubuntu3.16' });
  add('dbus', '1.12.20-2ubuntu4.1', 'simple interprocess messaging system (daemon and utilities)', { ...B, section: 'admin', prio: 'important', size: 524, units: ['dbus.service'] });
  add('apparmor', '3.0.4-2ubuntu2.3', 'user-space parser utility for AppArmor', { ...B, section: 'admin', size: 2648, bins: ['apparmor_parser', 'aa-status', 'apparmor_status'], units: ['apparmor.service'] });
  add('ufw', '0.36.1-4ubuntu0.1', 'program for managing a Netfilter firewall', { ...B, section: 'net', size: 842, bins: ['ufw'], units: ['ufw.service'], conf: ['/etc/default/ufw'] });
  add('unattended-upgrades', '2.8ubuntu1', 'automatic installation of security upgrades', { ...B, section: 'admin', size: 321, bins: ['unattended-upgrade'], units: ['unattended-upgrades.service'] });
  add('openssh-client', '1:8.9p1-3ubuntu0.7', 'secure shell (SSH) client, for secure access to remote machines', { ...B, section: 'net', prio: 'standard', size: 2594, bins: ['ssh', 'scp', 'sftp', 'ssh-keygen', 'ssh-copy-id', 'ssh-keyscan', 'ssh-add', 'ssh-agent'], conf: ['/etc/ssh/ssh_config'], newVer: '1:8.9p1-3ubuntu0.10' });
  add('openssh-server', '1:8.9p1-3ubuntu0.7', 'secure shell (SSH) server, for secure access from remote machines', { ...B, section: 'net', prio: 'optional', size: 1798, bins: ['sshd'], units: ['ssh.service'], conf: ['/etc/ssh/sshd_config'], files: ['/etc/ssh/sshd_config', '/usr/sbin/sshd'], newVer: '1:8.9p1-3ubuntu0.10', depends: ['openssh-client'] });
  add('openssl', '3.0.2-0ubuntu1.14', 'Secure Sockets Layer toolkit - cryptographic utility', { ...B, section: 'utils', prio: 'optional', size: 1486, bins: ['openssl'], newVer: '3.0.2-0ubuntu1.15' });
  add('libssl3', '3.0.2-0ubuntu1.14', 'Secure Sockets Layer toolkit - shared libraries', { ...B, section: 'libs', prio: 'optional', size: 5936, newVer: '3.0.2-0ubuntu1.15' });
  add('curl', '7.81.0-1ubuntu1.15', 'command line tool for transferring data with URL syntax', { ...B, section: 'web', size: 411, bins: ['curl'], newVer: '7.81.0-1ubuntu1.18', depends: ['libcurl4'] });
  add('libcurl4', '7.81.0-1ubuntu1.15', 'easy-to-use client-side URL transfer library (OpenSSL flavour)', { ...B, section: 'libs', size: 774, newVer: '7.81.0-1ubuntu1.18' });
  add('ca-certificates', '20230311ubuntu0.22.04.1', 'Common CA certificates', { ...B, section: 'misc', size: 392, newVer: '20240203~22.04.1', conf: ['/etc/ca-certificates.conf'] });
  add('tzdata', '2024a-0ubuntu0.22.04', 'time zone and daylight-saving time data', { ...B, section: 'libs', prio: 'required', size: 3414, newVer: '2024a-0ubuntu0.22.04.1' });
  add('rsync', '3.2.7-0ubuntu0.22.04.2', 'fast, versatile, remote (and local) file-copying tool', { ...B, section: 'net', size: 804, bins: ['rsync'], units: ['rsync.service'], newVer: '3.2.7-0ubuntu0.22.04.4' });
  add('iproute2', '5.15.0-1ubuntu2', 'networking and traffic control tools', { ...B, section: 'net', prio: 'important', size: 3278, bins: ['ip', 'ss', 'bridge', 'tc'] });
  add('iputils-ping', '3:20211215-1', 'Tools to test the reachability of network hosts', { ...B, section: 'net', prio: 'important', size: 124, bins: ['ping', 'ping6'] });
  add('netplan.io', '0.106.1-7ubuntu0.22.04.1', 'YAML network configuration abstraction for various backends', { ...B, section: 'admin', size: 549, bins: ['netplan'], conf: ['/etc/netplan/00-installer-config.yaml'] });
  add('python3', '3.10.6-1~22.04', 'interactive high-level object-oriented language (default python3 version)', { ...B, section: 'python', prio: 'optional', size: 74, bins: ['python3'] });
  add('snapd', '2.62+22.04ubuntu0.1', 'Daemon and tooling that enable snap packages', { ...B, section: 'devel', size: 98304, bins: ['snap'], units: ['snapd.service'] });
  add('cloud-init', '24.1.3-0ubuntu1~22.04.1', 'initialization and customization tool for cloud instances', { ...B, section: 'admin', size: 4488, bins: ['cloud-init'], conf: ['/etc/cloud/cloud.cfg'] });
  add('modemmanager', '1.20.0-1~ubuntu22.04.2', 'D-Bus service for managing modems', { ...B, section: 'net', size: 2688, bins: ['ModemManager', 'mmcli'], units: ['ModemManager.service'] });
  add('apache2', '2.4.52-1ubuntu4.9', 'Apache HTTP Server', { ...B, repo: 'main', section: 'httpd', size: 546, bins: ['apache2ctl', 'apachectl', 'a2enmod', 'a2dismod', 'a2ensite', 'a2dissite'], units: ['apache2.service'], depends: ['apache2-bin', 'apache2-data', 'apache2-utils'], conf: ['/etc/apache2/apache2.conf'], files: ['/etc/apache2/apache2.conf', '/usr/sbin/apache2', '/var/www/html/index.html'], suggests: ['apache2-doc', 'apache2-suexec-pristine'], dl: 97, home: 'https://httpd.apache.org/' });
  add('apache2-bin', '2.4.52-1ubuntu4.9', 'Apache HTTP Server (modules and other binary files)', { ...B, auto: true, section: 'httpd', size: 4756, dl: 1366, bins: ['apache2'], depends: ['libapr1', 'libaprutil1'] });
  add('apache2-data', '2.4.52-1ubuntu4.9', 'Apache HTTP Server (common files)', { ...B, auto: true, section: 'httpd', size: 480, dl: 165 });
  add('apache2-utils', '2.4.52-1ubuntu4.9', 'Apache HTTP Server (utility programs for web servers)', { ...B, auto: true, section: 'httpd', size: 342, dl: 90, bins: ['ab', 'htpasswd', 'htdigest'] });
  add('libapr1', '1.7.0-8ubuntu0.22.04.2', 'Apache Portable Runtime Library', { ...B, auto: true, section: 'libs', size: 345, dl: 108 });
  add('libaprutil1', '1.6.1-5ubuntu4.22.04.2', 'Apache Portable Runtime Utility Library', { ...B, auto: true, section: 'libs', size: 254, dl: 92 });
  add('nginx', '1.18.0-6ubuntu14.4', 'small, powerful, scalable web/proxy server', { ...B, repo: 'main', section: 'httpd', size: 1384, bins: ['nginx'], units: ['nginx.service'], depends: ['nginx-common'], conf: ['/etc/nginx/nginx.conf'], files: ['/etc/nginx/nginx.conf', '/usr/sbin/nginx'] });
  add('nginx-common', '1.18.0-6ubuntu14.4', 'small, powerful, scalable web/proxy server - common files', { ...B, auto: true, section: 'httpd', size: 600 });
  add('tuned', '2.20.0-1', 'Daemon that performs system tuning activities', { ...B, repo: 'universe', section: 'admin', size: 1580, bins: ['tuned', 'tuned-adm'], units: ['tuned.service'], conf: ['/etc/tuned/tuned-main.conf'] });
  add('linux-image-generic', '5.15.0.105.103', 'Generic Linux kernel image', { ...B, section: 'kernel', size: 17, newVer: '5.15.0.116.116' });

  // ---------- available from the archive ----------
  add('tmux', '3.2a-4ubuntu0.2', 'terminal multiplexer', { section: 'admin', size: 1111, dl: 440, bins: ['tmux'], home: 'https://tmux.github.io/', long: 'tmux enables a number of terminals to be created, accessed, and controlled from a single screen.', depends: ['libutempter0'] });
  add('libutempter0', '1.2.1-2build2', 'privileged helper for utmp/wtmp updates (runtime)', { auto: true, section: 'libs', size: 44, dl: 8 });
  add('wget', '1.21.2-2ubuntu1', 'retrieves files from the web', { section: 'web', prio: 'standard', size: 987, dl: 339, bins: ['wget'], conf: ['/etc/wgetrc'], files: ['/etc/wgetrc'], home: 'https://www.gnu.org/software/wget/' });
  add('tree', '2.0.2-1', 'displays directory tree, in color', { repo: 'universe', section: 'utils', size: 115, dl: 47, bins: ['tree'], home: 'http://mama.indstate.edu/users/ice/tree/' });
  add('htop', '3.0.5-7build2', 'interactive processes viewer', { repo: 'universe', section: 'utils', size: 292, dl: 128, bins: ['htop'], home: 'https://htop.dev/' });
  add('git', '1:2.34.1-1ubuntu1.10', 'fast, scalable, distributed revision control system', { section: 'vcs', size: 38112, dl: 3166, bins: ['git'], depends: ['git-man', 'liberror-perl'], home: 'https://git-scm.com/' });
  add('git-man', '1:2.34.1-1ubuntu1.10', 'fast, scalable, distributed revision control system (manual pages)', { auto: true, section: 'doc', size: 1770, dl: 954 });
  add('liberror-perl', '0.17029-1', 'Perl module for error/exception handling in an OO-ish way', { auto: true, section: 'perl', size: 40, dl: 26 });
  add('zsh', '5.8.1-1', 'shell with lots of features', { repo: 'main', section: 'shells', size: 6040, dl: 3130, bins: ['zsh'], home: 'https://www.zsh.org/' });
  add('tcsh', '6.22.04-1', 'TENEX C Shell, an enhanced version of Berkeley csh', { repo: 'universe', section: 'shells', size: 1196, dl: 424, bins: ['tcsh', 'csh'] });
  add('nmap', '7.91+dfsg1+really7.80+dfsg1-2ubuntu0.1', 'The Network Mapper', { repo: 'universe', section: 'net', size: 4290, dl: 1752, bins: ['nmap'], home: 'https://nmap.org' });
  add('net-tools', '1.60+git20181103.0eebece-1ubuntu5', 'NET-3 networking toolkit', { section: 'net', size: 800, dl: 204, bins: ['ifconfig', 'netstat', 'route', 'arp'] });
  add('dnsutils', '1:9.18.18-0ubuntu0.22.04.2', 'Transitional package for bind9-dnsutils', { section: 'net', size: 21, dl: 3, bins: ['dig', 'nslookup', 'host'] });
  add('traceroute', '1:2.1.0-2', 'Traces the route taken by packets over an IPv4/IPv6 network', { repo: 'universe', section: 'net', size: 114, dl: 45, bins: ['traceroute'] });
  add('telnet', '0.17-44build1', 'basic telnet client', { section: 'net', size: 154, dl: 40, bins: ['telnet'] });
  add('jq', '1.6-2.1ubuntu3', 'lightweight and flexible command-line JSON processor', { repo: 'universe', section: 'utils', size: 100, dl: 52, bins: ['jq'] });
  add('ncdu', '1.15.1-1', 'ncurses disk usage viewer', { repo: 'universe', section: 'utils', size: 100, dl: 40, bins: ['ncdu'] });
  add('lighttpd', '1.4.63-1ubuntu3.1', 'fast webserver with minimal memory footprint', { repo: 'universe', section: 'httpd', size: 1080, dl: 396, bins: ['lighttpd'], units: ['lighttpd.service'], conf: ['/etc/lighttpd/lighttpd.conf'], files: ['/etc/lighttpd/lighttpd.conf', '/usr/sbin/lighttpd'] });
  add('podman', '3.4.4+ds1-1ubuntu1', 'engine to run OCI-based containers in Pods', { repo: 'universe', section: 'admin', size: 51200, dl: 12000, bins: ['podman'], conf: ['/etc/containers/registries.conf'], files: ['/etc/containers/registries.conf', '/usr/bin/podman'] });
  add('docker.io', '24.0.7-0ubuntu2~22.04.1', 'Linux container runtime', { repo: 'universe', section: 'admin', size: 109000, dl: 29000, bins: ['docker', 'dockerd'], units: ['docker.service'], depends: ['containerd'], files: ['/usr/bin/docker', '/usr/bin/dockerd'] });
  add('containerd', '1.7.12-0ubuntu2~22.04.1', 'daemon to control runC', { repo: 'universe', section: 'admin', auto: true, size: 90000, dl: 30000, bins: ['containerd'], units: ['containerd.service'] });
  add('flatpak', '1.12.7-1ubuntu0.1', 'Application deployment framework for desktop apps', { repo: 'universe', section: 'admin', size: 6080, dl: 2400, bins: ['flatpak'], files: ['/usr/bin/flatpak'] });
  add('apt-file', '3.2.2', 'search for files within Debian packages (command-line interface)', { repo: 'universe', section: 'admin', size: 106, dl: 31, bins: ['apt-file'] });
  add('autofs', '5.1.8-1ubuntu1.1', 'kernel-based automounter for Linux', { depends: ['nfs-common'], repo: 'universe', section: 'net', size: 1276, dl: 440, bins: ['automount'], units: ['autofs.service'], conf: ['/etc/auto.master'] });
  add('nfs-common', '1:2.6.1-1ubuntu1.2', 'NFS support files common to client and server', { section: 'net', size: 1164, dl: 350, bins: ['showmount', 'mount.nfs'] });
  add('nfs-kernel-server', '1:2.6.1-1ubuntu1.2', 'support for NFS kernel server', { section: 'net', size: 1100, dl: 124, bins: ['exportfs'], units: ['nfs-server.service'], depends: ['nfs-common'], conf: ['/etc/exports'] });
  add('lvm2', '2.03.11-2.1ubuntu4', 'Linux Logical Volume Manager', { section: 'admin', size: 6900, dl: 1000, bins: ['pvcreate', 'vgcreate', 'lvcreate', 'lvextend', 'pvs', 'vgs', 'lvs', 'pvdisplay', 'vgdisplay', 'lvdisplay', 'vgextend', 'lvresize'] });
  add('xfsprogs', '5.13.0-1ubuntu2', 'Utilities for managing the XFS filesystem', { section: 'admin', size: 3400, dl: 780, bins: ['mkfs.xfs', 'xfs_growfs', 'xfs_info'] });
  add('apparmor-utils', '3.0.4-2ubuntu2.3', 'utilities for controlling AppArmor', { section: 'admin', size: 480, dl: 100, bins: ['aa-enforce', 'aa-complain', 'aa-disable', 'aa-genprof', 'aa-logprof'] });
  add('chrony', '4.2-2ubuntu2', 'Versatile implementation of the Network Time Protocol', { section: 'net', size: 640, dl: 280, bins: ['chronyc', 'chronyd'], units: ['chrony.service'], conf: ['/etc/chrony/chrony.conf'] });
  add('unrar', '1:6.1.5-1', 'Unarchiver for .rar files (non-free version)', { repo: 'multiverse', section: 'utils', size: 316, dl: 100, bins: ['unrar'] });
  add('build-essential', '12.9ubuntu3', 'Informational list of build-essential packages', { section: 'devel', size: 20, dl: 7100, bins: ['make', 'gcc'] });
  add('python3-pip', '22.0.2+dfsg-1ubuntu0.4', 'Python package installer', { repo: 'universe', section: 'python', size: 6000, dl: 1306, bins: ['pip3'] });
  add('vim', '2:8.2.3995-1ubuntu2.17', 'Vi IMproved - enhanced vi editor', { section: 'editors', size: 3700, dl: 1550, bins: ['vim', 'vimdiff'] });
  add('ftp', '20210827-4build1', 'classical file transfer client', { section: 'net', size: 100, dl: 40, bins: ['ftp'] });
  add('whois', '5.5.13', 'intelligent WHOIS client', { section: 'net', size: 400, dl: 70, bins: ['whois'] });
})();


/* services that arrive with packages which are not installed by default */
(function () {
  const U = (desc, exec, extra = '') => `[Unit]\nDescription=${desc}\nAfter=network.target\n\n[Service]\nType=simple\nExecStart=${exec}\n${extra}\n[Install]\nWantedBy=multi-user.target\n`;
  const V = window.SYSTEMD_VENDOR;
  V.push({ name: 'docker.service', pkg: 'docker.io', desc: 'Docker Application Container Engine', enabled: true, active: true, preset: 'enabled', text: U('Docker Application Container Engine', '/usr/sbin/dockerd -H fd:// --containerd=/run/containerd/containerd.sock', 'Restart=always\n').replace('Type=simple', 'Type=notify'), daemon: { comm: 'dockerd', args: '/usr/sbin/dockerd -H fd:// --containerd=/run/containerd/containerd.sock', user: 'root', restart: 'always', mem: 2, rss: 80000 } });
  V.push({ name: 'containerd.service', pkg: 'containerd', desc: 'containerd container runtime', enabled: true, active: true, preset: 'enabled', text: U('containerd container runtime', '/usr/bin/containerd', 'Restart=always\n'), daemon: { comm: 'containerd', args: '/usr/bin/containerd', user: 'root', restart: 'always', mem: 1, rss: 50000 } });
  V.push({ name: 'lighttpd.service', pkg: 'lighttpd', desc: 'Lighttpd Daemon', enabled: true, active: true, preset: 'enabled', text: U('Lighttpd Daemon', '/usr/sbin/lighttpd -D -f /etc/lighttpd/lighttpd.conf'), daemon: { comm: 'lighttpd', args: '/usr/sbin/lighttpd -D -f /etc/lighttpd/lighttpd.conf', user: 'www-data', ports: [{ port: 80 }] } });
  V.push({ name: 'autofs.service', pkg: 'autofs', desc: 'Automounts filesystems on demand', enabled: true, active: true, preset: 'enabled', text: U('Automounts filesystems on demand', '/usr/sbin/automount --pid-file /var/run/autofs.pid', 'ExecReload=/bin/kill -HUP $MAINPID\n'), daemon: { comm: 'automount', args: '/usr/sbin/automount --pid-file /var/run/autofs.pid', user: 'root' } });
  V.push({ name: 'nfs-server.service', pkg: 'nfs-kernel-server', desc: 'NFS server and services', enabled: true, active: true, preset: 'enabled', exited: true, text: '[Unit]\nDescription=NFS server and services\n\n[Service]\nType=oneshot\nRemainAfterExit=yes\nExecStart=/usr/sbin/exportfs -r\n\n[Install]\nWantedBy=multi-user.target\n', daemon: { comm: 'nfsd', args: '[nfsd]', user: 'root', ports: [{ port: 2049 }] } });
  V.push({ name: 'chrony.service', pkg: 'chrony', desc: 'chrony, an NTP client/server', enabled: true, active: true, preset: 'enabled', text: U('chrony, an NTP client/server', '/usr/sbin/chronyd -F 1'), daemon: { comm: 'chronyd', args: '/usr/sbin/chronyd -F 1', user: '_chrony' } });
})();

/* commands that only work while their package is installed */
const CMD_PKG = {};
for (const p of window.PKGS) for (const b of p.bins) if (!p.base) CMD_PKG[b] = p.name;

const Pkg = {
  mkdirp(fs, path) { let cur = ''; for (const part of path.split('/').filter(Boolean)) { cur += '/' + part; if (!fs.lookup(cur)) fs.mkdir(cur, { owner: 'root', group: 'root', mode: 0o755 }); } },
  db(name) { return window.PKGS.find(p => p.name === name) || null; },
  defaultInstalled(name) { const p = this.db(name); return !!(p && p.base); },
  st(shell) {
    if (!shell.sys.pkg) {
      const inst = {};
      for (const p of window.PKGS) if (p.base) inst[p.name] = { ver: p.ver, status: 'ii', auto: p.auto, held: false };
      shell.sys.pkg = { inst, hist: [], indexComps: new Set(['main', 'restricted', 'universe']), updated: true, histId: 0 };
    }
    return shell.sys.pkg;
  },
  installed(shell, name) { const e = this.st(shell).inst[name]; return !!e && e.status === 'ii'; },
  ver(shell, name) { const e = this.st(shell).inst[name]; return e ? e.ver : null; },
  candidate(shell, p) { return p.newVer && this.installedOrNew(shell, p) ? p.newVer : p.ver; },
  installedOrNew(shell, p) { return true; },
  upgradable(shell) { const s = this.st(shell); return window.PKGS.filter(p => p.newVer && s.inst[p.name] && s.inst[p.name].status === 'ii' && s.inst[p.name].ver !== p.newVer); },
  missingCmd(shell, name) { const p = CMD_PKG[name]; return p && !this.installed(shell, p) ? p : null; },

  // enabled archive components from sources.list(.d) (non-comment deb lines for the Ubuntu archives)
  components(shell) {
    const set = new Set();
    const texts = [];
    const main = shell.fs.lookup('/etc/apt/sources.list'); if (main && main.type === 'file') texts.push(main.content);
    const d = shell.fs.lookup('/etc/apt/sources.list.d');
    if (d) for (const nd of Object.values(d.children)) if (nd.type === 'file') texts.push(nd.content);
    for (const t of texts) for (const l of t.split('\n')) {
      const m = /^\s*deb\s+(?:\[[^\]]*\]\s+)?(\S+)\s+(\S+)\s+(.+)$/.exec(l);
      if (m && /ubuntu\.com/.test(m[1])) for (const c of m[3].trim().split(/\s+/)) set.add(c);
    }
    return set;
  },
  sourceLines(shell) {
    const out = [];
    const files = [['/etc/apt/sources.list', shell.fs.lookup('/etc/apt/sources.list')]];
    const d = shell.fs.lookup('/etc/apt/sources.list.d');
    if (d) for (const [n, nd] of Object.entries(d.children)) if (nd.type === 'file') files.push(['/etc/apt/sources.list.d/' + n, nd]);
    for (const [path, nd] of files) if (nd && nd.type === 'file') for (const l of nd.content.split('\n')) {
      const m = /^\s*deb\s+(?:\[[^\]]*\]\s+)?(\S+)\s+(\S+)\s+(.+)$/.exec(l);
      if (m) out.push({ url: m[1], suite: m[2], comps: m[3].trim().split(/\s+/), path });
    }
    return out;
  },
  available(shell, p) {
    if (p.repo === 'multiverse' || p.repo === 'universe' || p.repo === 'restricted' || p.repo === 'main') return this.st(shell).indexComps.has(p.repo);
    return true;
  },

  /* ---------- files and services of a package ---------- */
  stubContent(name) { return `\x7fELF\x02\x01\x01 (${name})\n`; },
  materialize(shell, p) {
    const fs = shell.fs;
    for (const b of p.bins) {
      const path = (['mount', 'umount', 'su', 'ip', 'ss'].includes(b) ? '/usr/bin/' : (/^(sshd|cron|apache2|nginx|rsyslogd|ufw|lighttpd|ModemManager|tuned|automount|exportfs|dockerd|containerd|chronyd)$/.test(b) ? '/usr/sbin/' : '/usr/bin/')) + b;
      if (!fs.lookup(path, false)) { Pkg.mkdirp(fs, path.replace(/\/[^/]*$/, ''), { owner: 'root' }); fs.writeFile(path, this.stubContent(b), { owner: 'root', group: 'root', mode: 0o755 }); }
    }
    for (const f of p.files) if (!fs.lookup(f, false)) { Pkg.mkdirp(fs, f.replace(/\/[^/]*$/, ''), { owner: 'root' }); fs.writeFile(f, /\.html$/.test(f) ? '<!DOCTYPE html>\n<html>\n<head><title>Apache2 Ubuntu Default Page: It works</title></head>\n<body>\n<h1>Apache2 Default Page</h1>\n<p>It works! This is the default welcome page used to test the correct operation of the Apache2 server after installation on Ubuntu systems.</p>\n</body>\n</html>\n' : /\.(conf|cfg)$|wgetrc|\/etc\//.test(f) ? `# ${f} (${p.name})\n` : this.stubContent(p.name), { owner: 'root', group: 'root', mode: /\/etc\//.test(f) ? 0o644 : 0o755 }); }
    fs.writeFile(`/usr/share/doc/${p.name}/copyright`, `Format: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/\nUpstream-Name: ${p.name}\n`, { owner: 'root', group: 'root', mode: 0o644 });
  },
  async installUnits(shell, p, autostart) {
    for (const un of p.units) {
      const v = window.SYSTEMD_VENDOR.find(x => x.name === un);
      if (!v) continue;
      if (!shell.fs.lookup(`/lib/systemd/system/${un}`, false)) shell.fs.writeFile(`/lib/systemd/system/${un}`, v.text, { owner: 'root', group: 'root', mode: 0o644 });
      if (v.svcText && v.unit && !shell.fs.lookup(`/lib/systemd/system/${v.unit}`, false)) shell.fs.writeFile(`/lib/systemd/system/${v.unit}`, v.svcText, { owner: 'root', group: 'root', mode: 0o644 });
      if (autostart && v.enabled !== 'static' && /\.service$/.test(un)) {
        Systemd.enable(shell, un);
        const rt = Systemd.rt(shell, un); rt.active = 'inactive';
        await Systemd.startUnit(shell, un);
      }
    }
  },
  removeUnits(shell, p) {
    for (const un of p.units) {
      Systemd.stopUnit(shell, un);
      for (const l of Systemd.enabledLinks(shell, un)) shell.fs.remove(l);
      shell.fs.remove(`/lib/systemd/system/${un}`);
      const v = window.SYSTEMD_VENDOR.find(x => x.name === un);
      if (v && v.unit) shell.fs.remove(`/lib/systemd/system/${v.unit}`);
      const sd = Systemd.sd(shell); delete sd.units[un]; delete sd.loaded[un];
    }
  },
  dematerialize(shell, p, purge) {
    const fs = shell.fs;
    for (const b of p.bins) for (const d of ['/usr/bin/', '/usr/sbin/']) { const n = fs.lookup(d + b, false); if (n && n.type === 'file' && /ELF/.test(n.content || '')) fs.remove(d + b); }
    for (const f of p.files) { if (p.conf.includes(f) && !purge) continue; fs.remove(f); }
    if (purge) for (const f of p.conf) fs.remove(f);
    fs.remove(`/usr/share/doc/${p.name}/copyright`);
  },

  /* ---------- state changes ---------- */
  async setInstalled(shell, p, o = {}) {
    const s = this.st(shell);
    s.inst[p.name] = { ver: p.newVer && o.latest ? p.newVer : p.ver, status: 'ii', auto: !!o.auto, held: false };
    this.materialize(shell, p);
    if (p.post) p.post(shell);
    await this.installUnits(shell, p, o.autostart === false || shell.isContainer ? false : (o.silent ? false : true));
  },
  async setRemoved(shell, p, purge) {
    const s = this.st(shell);
    this.removeUnits(shell, p);
    this.dematerialize(shell, p, purge);
    if (!purge && p.conf.length) s.inst[p.name] = { ver: p.ver, status: 'rc', auto: false, held: false }; else delete s.inst[p.name];
    for (const [k, e] of Object.entries(s.inst)) if (e.status === 'rc' && k === p.name && purge) delete s.inst[k];
  },
  // quiet install for lab setup / tests: also installs dependencies, no output
  async ensure(shell, name, o = {}) {
    const p = this.db(name); if (!p) return;
    if (this.installed(shell, name)) return;
    for (const d of this.closure(shell, [name]).filter(x => x.name !== name)) await this.setInstalled(shell, d, { auto: true, silent: true });
    await this.setInstalled(shell, p, { silent: o.silent !== false, autostart: o.autostart });
    this.writeStatus(shell);
  },
  async ensureAbsent(shell, name, purge) {
    const p = this.db(name); if (!p) return;
    const s = this.st(shell);
    if (!s.inst[name]) return;
    await this.setRemoved(shell, p, purge !== false);
    this.writeStatus(shell);
  },

  closure(shell, names, seen = new Set()) {
    const out = [];
    const walk = (n) => {
      if (seen.has(n)) return; seen.add(n);
      const p = this.db(n); if (!p) return;
      for (const d of p.depends) walk(d);
      if (!this.installed(shell, n)) out.push(p);
    };
    for (const n of names) walk(n);
    return out;
  },
  // packages that were installed as dependencies and are no longer needed
  orphans(shell) {
    const s = this.st(shell);
    const needed = new Set();
    const walk = (n) => { if (needed.has(n)) return; needed.add(n); const p = this.db(n); if (p) p.depends.forEach(walk); };
    for (const [n, e] of Object.entries(s.inst)) if (e.status === 'ii' && !e.auto) walk(n);
    return Object.entries(s.inst).filter(([n, e]) => e.status === 'ii' && e.auto && !needed.has(n)).map(([n]) => this.db(n)).filter(Boolean);
  },

  /* ---------- the dpkg database as text ---------- */
  statusText(shell) {
    const s = this.st(shell);
    return Object.entries(s.inst).sort().map(([n, e]) => this.stanza(shell, this.db(n), e)).filter(Boolean).join('\n');
  },
  stanza(shell, p, e) {
    if (!p) return null;
    const status = e && e.status === 'ii' ? (e.held ? 'hold ok installed' : 'install ok installed') : e ? 'deinstall ok config-files' : 'purge ok not-installed';
    const L = [`Package: ${p.name}`];
    if (p.essential) L.push('Essential: yes');
    L.push(`Status: ${status}`, `Priority: ${p.prio}`, `Section: ${p.section}`, `Installed-Size: ${p.size}`, `Maintainer: ${p.maint}`, `Architecture: ${p.arch}`, `Version: ${e ? e.ver : p.ver}`);
    if (p.depends.length) L.push(`Depends: ${p.depends.join(', ')}`);
    if (p.suggests.length) L.push(`Suggests: ${p.suggests.join(', ')}`);
    L.push(`Description: ${p.desc}`);
    const long = (p.long && p.long !== p.desc ? p.long : '').split('\n').filter(Boolean);
    for (const l of long) L.push(' ' + l);
    if (p.conf.length) L.push('Conffiles:', ...p.conf.map(f => ` ${f} 1c6d8b0e9a7f3d2c4b5a69788796a5b4`));
    if (p.home) L.push(`Homepage: ${p.home}`);
    return L.join('\n') + '\n';
  },
  writeStatus(shell) {
    const f = shell.fs.lookup('/var/lib/dpkg/status');
    const text = this.statusText(shell);
    if (f) f.content = text; else { Pkg.mkdirp(shell.fs, '/var/lib/dpkg', { owner: 'root' }); shell.fs.writeFile('/var/lib/dpkg/status', text, { owner: 'root', group: 'root', mode: 0o644 }); }
  },
  logHistory(shell, user, cmdline, action, pkgs) {
    const s = this.st(shell);
    s.histId++;
    const now = Clock.now(shell), tz = Clock.tz(shell);
    const stamp = (ms) => Clock.format('%Y-%m-%d  %H:%M:%S', ms, tz);
    const entry = `Start-Date: ${stamp(now)}\nCommandline: ${cmdline}\nRequested-By: ${user} (${Acct.uidOf(shell.fs, user) ?? 1000})\n${action}: ${pkgs.map(p => `${p.name}:amd64 (${p.ver}${p.auto ? ', automatic' : ''})`).join(', ')}\nEnd-Date: ${stamp(now + 2000)}\n\n`;
    s.hist.push({ action, names: pkgs.map(p => p.name), cmd: cmdline });
    for (const path of ['/var/log/apt/history.log']) {
      let f = shell.fs.lookup(path);
      if (!f) { Pkg.mkdirp(shell.fs, '/var/log/apt', { owner: 'root' }); f = shell.fs.writeFile(path, '', { owner: 'root', group: 'root', mode: 0o644 }); }
      f.content += entry;
    }
    const dl = shell.fs.lookup('/var/log/dpkg.log');
    const dstamp = Clock.format('%Y-%m-%d %H:%M:%S', now, tz);
    if (dl) for (const p of pkgs) dl.content += `${dstamp} ${action === 'Install' ? 'install' : action === 'Remove' ? 'remove' : action === 'Purge' ? 'purge' : 'upgrade'} ${p.name}:amd64 ${action === 'Install' ? '<none> ' : ''}${p.ver}\n`;
  },
};
window.Pkg = Pkg;

/* post-install steps */
Pkg.db('docker.io').post = (shell) => { const gs = Acct.group(shell.fs); if (!gs.some(g => g.name === 'docker')) { gs.push({ name: 'docker', gid: 999, members: [] }); Acct.writeGroup(shell.fs, gs); } };
window.CMD_PKG = CMD_PKG;

window.SYS_INIT.push(function seedPackages(shell) { Pkg.st(shell); Pkg.writeStatus(shell); });

window.FS_SEEDS = window.FS_SEEDS || [];
window.FS_SEEDS.push(function seedPkgFiles(fs, mk, mkfile) {
  mk('/etc/apt'); mk('/etc/apt/sources.list.d'); mk('/var/lib/apt/lists'); mk('/var/lib/dpkg'); mk('/var/log/apt'); mk('/var/cache/apt/archives'); mk('/usr/share/doc');
  mkfile('/etc/apt/sources.list', '# See http://help.ubuntu.com/community/UpgradeNotes for how to upgrade to\n# newer versions of the distribution.\ndeb http://archive.ubuntu.com/ubuntu jammy main restricted\n# deb-src http://archive.ubuntu.com/ubuntu jammy main restricted\n\n## Major bug fix updates produced after the final release of the\n## distribution.\ndeb http://archive.ubuntu.com/ubuntu jammy-updates main restricted\n# deb-src http://archive.ubuntu.com/ubuntu jammy-updates main restricted\n\n## N.B. software from this repository is ENTIRELY UNSUPPORTED by the Ubuntu\n## team. Also, please note that software in universe WILL NOT receive any\n## review or updates from the Ubuntu security team.\ndeb http://archive.ubuntu.com/ubuntu jammy universe\n# deb-src http://archive.ubuntu.com/ubuntu jammy universe\ndeb http://archive.ubuntu.com/ubuntu jammy-updates universe\n# deb-src http://archive.ubuntu.com/ubuntu jammy-updates universe\n\n## N.B. software from this repository is ENTIRELY UNSUPPORTED by the Ubuntu\n## team, and may not be under a free licence. Please satisfy yourself as to\n## your rights to use the software. Also, please note that software in\n## multiverse WILL NOT receive any review or updates from the Ubuntu\n## security team.\n# deb http://archive.ubuntu.com/ubuntu jammy multiverse\n# deb-src http://archive.ubuntu.com/ubuntu jammy multiverse\n# deb http://archive.ubuntu.com/ubuntu jammy-updates multiverse\n# deb-src http://archive.ubuntu.com/ubuntu jammy-updates multiverse\n\ndeb http://security.ubuntu.com/ubuntu jammy-security main restricted\n# deb-src http://security.ubuntu.com/ubuntu jammy-security main restricted\ndeb http://security.ubuntu.com/ubuntu jammy-security universe\n# deb-src http://security.ubuntu.com/ubuntu jammy-security universe\n# deb http://security.ubuntu.com/ubuntu jammy-security multiverse\n# deb-src http://security.ubuntu.com/ubuntu jammy-security multiverse\n', { mode: 0o644 });
  mkfile('/var/log/apt/history.log', '', { mode: 0o644 });
  mkfile('/var/log/apt/term.log', '', { mode: 0o640, group: 'adm' });
  mkfile('/var/log/dpkg.log', '', { mode: 0o644 });
  mkfile('/var/lib/apt/lists/archive.ubuntu.com_ubuntu_dists_jammy_InRelease', 'Origin: Ubuntu\nLabel: Ubuntu\nSuite: jammy\nVersion: 22.04\nCodename: jammy\n', { mode: 0o644 });
  mkfile('/var/lib/apt/lists/lock', '', { mode: 0o640 });
  mkfile('/etc/wgetrc', '# wget configuration\n', { mode: 0o644 });
});

/* ============================ output helpers ============================ */
(function () {
  const root = (ctx) => ctx.user === 'root';
  const lockErr = (ctx, what) => {
    if (what === 'update') ctx.err('Reading package lists... Done\nE: Could not open lock file /var/lib/apt/lists/lock - open (13: Permission denied)\nE: Unable to lock directory /var/lib/apt/lists/\nW: Problem unlinking the file /var/cache/apt/pkgcache.bin - RemoveCaches (13: Permission denied)\nW: Problem unlinking the file /var/cache/apt/srcpkgcache.bin - RemoveCaches (13: Permission denied)\n');
    else ctx.err('E: Could not open lock file /var/lib/dpkg/lock-frontend - open (13: Permission denied)\nE: Unable to acquire the dpkg frontend lock (/var/lib/dpkg/lock-frontend), are you root?\n');
  };
  const num = (n) => n.toLocaleString('en-US');
  const wrap = (names) => { const lines = []; let cur = ' '; for (const n of names) { if ((cur + ' ' + n).length > 78) { lines.push(cur); cur = ' '; } cur += ' ' + n; } lines.push(cur); return lines.join('\n'); };
  const READ = 'Reading package lists... Done\nBuilding dependency tree... Done\nReading state information... Done\n';

  function parseApt(args) {
    const o = { y: false, simulate: false, flags: new Set(), pos: [], noRecommends: false };
    for (const a of args) {
      if (a === '-y' || a === '--yes' || a === '--assume-yes' || a === '-yy') o.y = true;
      else if (a === '-s' || a === '--simulate' || a === '--just-print' || a === '--dry-run') o.simulate = true;
      else if (a === '-q' || a === '-qq' || a === '--quiet') o.flags.add('quiet');
      else if (a === '--no-install-recommends') o.noRecommends = true;
      else if (/^-[a-zA-Z]+$/.test(a)) { for (const c of a.slice(1)) { if (c === 'y') o.y = true; else if (c === 's') o.simulate = true; else o.flags.add(c); } }
      else if (a.startsWith('--')) o.flags.add(a.slice(2));
      else o.pos.push(a);
    }
    return o;
  }

  async function confirm(ctx, o) {
    if (o.y) return true;
    const ans = await ctx.term.readLine('Do you want to continue? [Y/n] ');
    if (ans === null || ans === undefined) return false;
    return !/^n/i.test(ans.trim());
  }

  function installPlan(ctx, names) {
    const sh = ctx.shell, s = Pkg.st(sh);
    const unknown = [], already = [], req = [];
    for (const raw of names) {
      const n = raw.replace(/[=/].*$/, '').replace(/:amd64$/, '');
      const p = Pkg.db(n);
      if (!p || !Pkg.available(sh, p) && !Pkg.installed(sh, n)) { unknown.push(n); continue; }
      if (Pkg.installed(sh, n)) { already.push(p); const e = s.inst[n]; const up = p.newVer && e.ver !== p.newVer && !e.held; if (up) req.push({ p, upgrade: true }); continue; }
      req.push({ p, upgrade: false });
    }
    return { unknown, already, req };
  }

  async function aptInstall(ctx, args, o, cmdName) {
    const sh = ctx.shell, s = Pkg.st(sh);
    if (!o.pos.length) { ctx.out(READ); ctx.out('0 upgraded, 0 newly installed, 0 to remove and ' + Pkg.upgradable(sh).length + ' not upgraded.\n'); return 0; }
    const { unknown, already, req } = installPlan(ctx, o.pos);
    if (unknown.length) {
      ctx.out(READ);
      for (const n of unknown) {
        const p = Pkg.db(n);
        if (p) ctx.err(`E: Unable to locate package ${n}\n`); else ctx.err(`E: Unable to locate package ${n}\n`);
      }
      return 100;
    }
    ctx.out(READ);
    const newPkgs = req.filter(r => !r.upgrade).map(r => r.p);
    const upgrades = req.filter(r => r.upgrade).map(r => r.p);
    for (const p of already) if (!upgrades.includes(p)) ctx.out(`${p.name} is already the newest version (${s.inst[p.name].ver}).\n`);
    const deps = Pkg.closure(sh, newPkgs.map(p => p.name)).filter(p => !newPkgs.includes(p));
    const all = [...deps, ...newPkgs];
    const held = Object.entries(s.inst).filter(([, e]) => e.held).length;
    if (!all.length && !upgrades.length) { ctx.out(`0 upgraded, 0 newly installed, 0 to remove and ${Pkg.upgradable(sh).length} not upgraded.\n`); return 0; }
    if (deps.length) ctx.out(`The following additional packages will be installed:\n${wrap(deps.map(p => p.name))}\n`);
    const sugg = [...new Set(newPkgs.flatMap(p => p.suggests))];
    if (sugg.length) ctx.out(`Suggested packages:\n${wrap(sugg)}\n`);
    if (all.length) ctx.out(`The following NEW packages will be installed:\n${wrap(all.map(p => p.name))}\n`);
    if (upgrades.length) ctx.out(`The following packages will be upgraded:\n${wrap(upgrades.map(p => p.name))}\n`);
    const kb = all.reduce((a, p) => a + p.dl, 0) + upgrades.reduce((a, p) => a + p.dl, 0), disk = all.reduce((a, p) => a + p.size, 0);
    ctx.out(`${upgrades.length} upgraded, ${all.length} newly installed, 0 to remove and ${Math.max(0, Pkg.upgradable(sh).length - upgrades.length)} not upgraded.\n`);
    if (o.simulate) { for (const p of all) ctx.out(`Inst ${p.name} (${p.ver} Ubuntu:22.04/jammy-updates [amd64])\n`); for (const p of all) ctx.out(`Conf ${p.name} (${p.ver} Ubuntu:22.04/jammy-updates [amd64])\n`); return 0; }
    if (!root(ctx)) { lockErr(ctx); return 100; }
    ctx.out(`Need to get ${num(kb)} kB of archives.\nAfter this operation, ${num(disk)} kB of additional disk space will be used.\n`);
    if (!(await confirm(ctx, o))) { ctx.out('Abort.\n'); return 1; }
    let i = 0;
    for (const p of [...all, ...upgrades]) ctx.out(`Get:${++i} http://archive.ubuntu.com/ubuntu jammy-updates/${p.repo} amd64 ${p.name} amd64 ${p.newVer && upgrades.includes(p) ? p.newVer : p.ver} [${num(p.dl)} kB]\n`);
    ctx.out(`Fetched ${num(kb)} kB in 1s (${num(Math.round(kb * 1.3))} kB/s)\n`);
    const dbn = 71000 + Object.keys(s.inst).length * 7;
    let first = true;
    for (const p of all) {
      ctx.out(`Selecting previously unselected package ${p.name}.\n`);
      if (first) { ctx.out(`(Reading database ... ${num(dbn)} files and directories currently installed.)\n`); first = false; }
      ctx.out(`Preparing to unpack .../${p.name}_${p.ver}_amd64.deb ...\nUnpacking ${p.name} (${p.ver}) ...\n`);
    }
    for (const p of upgrades) ctx.out(`Preparing to unpack .../${p.name}_${p.newVer}_amd64.deb ...\nUnpacking ${p.name} (${p.newVer}) over (${s.inst[p.name].ver}) ...\n`);
    for (const p of all) {
      ctx.out(`Setting up ${p.name} (${p.ver}) ...\n`);
      await Pkg.setInstalled(sh, p, { auto: !newPkgs.includes(p), latest: false });
      if (p.units.length) for (const un of p.units) {
        const v = window.SYSTEMD_VENDOR.find(x => x.name === un);
        if (v && v.enabled === true && v.preset !== 'static') ctx.out(`Created symlink /etc/systemd/system/multi-user.target.wants/${un} → /lib/systemd/system/${un}.\n`);
      }
    }
    for (const p of upgrades) { ctx.out(`Setting up ${p.name} (${p.newVer}) ...\n`); s.inst[p.name].ver = p.newVer; }
    ctx.out('Processing triggers for man-db (2.10.2-1) ...\n');
    Pkg.logHistory(sh, ctx.user, o.raw || `apt install ${o.pos.join(' ')}`, 'Install', all);
    if (upgrades.length) Pkg.logHistory(sh, ctx.user, o.raw || `apt install ${o.pos.join(' ')}`, 'Upgrade', upgrades);
    Pkg.writeStatus(sh);
    return 0;
  }

  async function aptRemove(ctx, o, purge) {
    const sh = ctx.shell, s = Pkg.st(sh);
    ctx.out(READ);
    const targets = [];
    for (const raw of o.pos) {
      const n = raw.replace(/:amd64$/, '');
      const p = Pkg.db(n);
      const e = s.inst[n];
      if (!p) { ctx.err(`E: Unable to locate package ${n}\n`); return 100; }
      if (!e || (e.status !== 'ii' && !(purge && e.status === 'rc'))) { ctx.err(`Package '${n}' is not installed, so not removed\n`); continue; }
      if (p.essential) { ctx.err(`E: Removing essential system-critical packages is not permitted. This might break the system.\n`); return 100; }
      targets.push(p);
    }
    if (!targets.length) { ctx.out(`0 upgraded, 0 newly installed, 0 to remove and ${Pkg.upgradable(sh).length} not upgraded.\n`); return 0; }
    const gone = new Set(targets.map(t => t.name));
    const futureOrph = (() => { const needed = new Set(); const walk = (n) => { if (needed.has(n) || gone.has(n)) return; needed.add(n); const p = Pkg.db(n); if (p) p.depends.forEach(walk); }; for (const [n, e] of Object.entries(s.inst)) if (e.status === 'ii' && !e.auto && !gone.has(n)) walk(n); return Object.entries(s.inst).filter(([n, e]) => e.status === 'ii' && e.auto && !needed.has(n) && !gone.has(n)).map(([n]) => n); })();
    if (futureOrph.length) ctx.out(`The following packages were automatically installed and are no longer required:\n${wrap(futureOrph)}\nUse 'sudo apt autoremove' to remove them.\n`);
    ctx.out(`The following packages will be REMOVED:\n${wrap(targets.map(t => t.name))}\n`);
    const freed = targets.reduce((a, p) => a + p.size, 0);
    ctx.out(`0 upgraded, 0 newly installed, ${targets.length} to remove and ${Pkg.upgradable(sh).length} not upgraded.\nAfter this operation, ${num(freed)} kB disk space will be freed.\n`);
    if (o.simulate) { for (const p of targets) ctx.out(`Remv ${p.name} [${p.ver}]\n`); return 0; }
    if (!root(ctx)) { lockErr(ctx); return 100; }
    if (!(await confirm(ctx, o))) { ctx.out('Abort.\n'); return 1; }
    ctx.out(`(Reading database ... ${num(71000 + Object.keys(s.inst).length * 7)} files and directories currently installed.)\n`);
    for (const p of targets) { ctx.out(`Removing ${p.name} (${p.ver}) ...\n`); await Pkg.setRemoved(sh, p, purge); }
    if (targets.some(t => t.conf.length) && !purge) { /* conffiles stay: dpkg shows "rc" */ }
    ctx.out('Processing triggers for man-db (2.10.2-1) ...\n');
    Pkg.logHistory(sh, ctx.user, o.raw || `apt ${purge ? 'purge' : 'remove'} ${o.pos.join(' ')}`, purge ? 'Purge' : 'Remove', targets);
    Pkg.writeStatus(sh);
    return 0;
  }

  async function aptAutoremove(ctx, o) {
    const sh = ctx.shell;
    ctx.out(READ);
    const orph = Pkg.orphans(sh);
    if (!orph.length) { ctx.out(`0 upgraded, 0 newly installed, 0 to remove and ${Pkg.upgradable(sh).length} not upgraded.\n`); return 0; }
    ctx.out(`The following packages will be REMOVED:\n${wrap(orph.map(p => p.name))}\n0 upgraded, 0 newly installed, ${orph.length} to remove and ${Pkg.upgradable(sh).length} not upgraded.\nAfter this operation, ${num(orph.reduce((a, p) => a + p.size, 0))} kB disk space will be freed.\n`);
    if (!root(ctx)) { lockErr(ctx); return 100; }
    if (!(await confirm(ctx, o))) { ctx.out('Abort.\n'); return 1; }
    for (const p of orph) { ctx.out(`Removing ${p.name} (${p.ver}) ...\n`); await Pkg.setRemoved(sh, p, false); }
    Pkg.logHistory(sh, ctx.user, o.raw || 'apt autoremove', 'Remove', orph);
    Pkg.writeStatus(sh);
    return 0;
  }

  function aptUpdate(ctx) {
    const sh = ctx.shell, s = Pkg.st(sh);
    if (!root(ctx)) { lockErr(ctx, 'update'); return 100; }
    const srcs = Pkg.sourceLines(sh);
    const seen = new Set(); let i = 0;
    for (const sline of srcs) {
      const key = sline.url + sline.suite; if (seen.has(key)) continue; seen.add(key);
      i++;
      ctx.out(`${/ppa|launchpad/.test(sline.url) ? 'Get' : (i === 1 ? 'Hit' : 'Get')}:${i} ${sline.url} ${sline.suite} InRelease${i === 1 ? '' : ' [119 kB]'}\n`);
    }
    s.indexComps = Pkg.components(sh);
    s.updated = true;
    const n = Pkg.upgradable(sh).length;
    ctx.out(`Fetched ${num(i * 119)} kB in 1s (${num(i * 143)} kB/s)\n` + READ + (n ? `${n} package${n > 1 ? 's' : ''} can be upgraded. Run 'apt list --upgradable' to see ${n > 1 ? 'them' : 'it'}.\n` : 'All packages are up to date.\n'));
    return 0;
  }

  function listPkgs(ctx, o) {
    const sh = ctx.shell, s = Pkg.st(sh);
    const pat = o.pos[0];
    ctx.err('\nWARNING: apt does not have a stable CLI interface. Use with caution in scripts.\n\n');
    ctx.out('Listing... Done\n');
    let list = window.PKGS.slice().sort((a, b) => a.name.localeCompare(b.name));
    if (o.flags.has('installed')) list = list.filter(p => Pkg.installed(sh, p.name));
    if (o.flags.has('upgradable')) list = Pkg.upgradable(sh).sort((a, b) => a.name.localeCompare(b.name));
    if (pat) { const re = new RegExp(pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')); list = list.filter(p => re.test(p.name)); }
    list = list.filter(p => Pkg.available(sh, p) || Pkg.installed(sh, p.name));
    for (const p of list) {
      const e = s.inst[p.name]; const inst = e && e.status === 'ii';
      const ver = o.flags.has('upgradable') ? p.newVer : (p.newVer && inst ? p.newVer : p.ver);
      const suite = p.newVer ? 'jammy-updates,jammy-security' : 'jammy';
      const tag = inst ? (o.flags.has('upgradable') ? `[upgradable from: ${e.ver}]` : (e.ver !== ver ? `[installed,upgradable to: ${ver}]` : (e.auto ? '[installed,automatic]' : '[installed]'))) : '';
      ctx.out(`${p.name}/${suite}${inst && !o.flags.has('upgradable') && e.ver === ver ? ',now' : ''} ${ver} amd64 ${tag}`.replace(/\s+$/, '') + '\n');
    }
    return 0;
  }

  function showPkg(ctx, name) {
    const sh = ctx.shell;
    const p = Pkg.db(name);
    if (!p || (!Pkg.available(sh, p) && !Pkg.installed(sh, name))) { ctx.err(`E: No packages found\n`); return 100; }
    const e = Pkg.st(sh).inst[name];
    const ver = e && e.status === 'ii' ? e.ver : (p.newVer || p.ver);
    ctx.out(`Package: ${p.name}\nVersion: ${ver}\nPriority: ${p.prio}\nSection: ${p.repo === 'main' ? '' : p.repo + '/'}${p.section}\nOrigin: Ubuntu\nMaintainer: ${p.maint}\nOriginal-Maintainer: Debian Developers <debian-devel@lists.debian.org>\nBugs: https://bugs.launchpad.net/ubuntu/+filebug\nInstalled-Size: ${num(p.size)} kB\n${p.depends.length ? `Depends: ${p.depends.join(', ')}\n` : ''}${p.suggests.length ? `Suggests: ${p.suggests.join(', ')}\n` : ''}${p.home ? `Homepage: ${p.home}\n` : ''}Download-Size: ${num(p.dl)} kB\nAPT-Manual-Installed: ${e && e.status === 'ii' && !e.auto ? 'yes' : 'no'}\nAPT-Sources: http://archive.ubuntu.com/ubuntu jammy-updates/${p.repo} amd64 Packages\nDescription: ${p.desc}\n${p.long !== p.desc ? ' ' + p.long.split('\n').join('\n ') + '\n' : ''}\n`);
    return 0;
  }

  function searchPkgs(ctx, terms, o) {
    const sh = ctx.shell;
    if (!terms.length) { ctx.err('E: You must give at least one search pattern\n'); return 100; }
    const res = window.PKGS.filter(p => (Pkg.available(sh, p) || Pkg.installed(sh, p.name)) && terms.every(t => { const re = new RegExp(t, 'i'); return re.test(p.name) || re.test(p.desc) || re.test(p.long); })).sort((a, b) => a.name.localeCompare(b.name));
    if (o.apt) { ctx.err('\nWARNING: apt does not have a stable CLI interface. Use with caution in scripts.\n\n'); ctx.out('Sorting... Done\nFull Text Search... Done\n'); }
    for (const p of res) {
      const e = Pkg.st(sh).inst[p.name]; const inst = e && e.status === 'ii';
      if (o.apt) ctx.out(`${p.name}/${p.newVer ? 'jammy-updates,jammy-security' : 'jammy'}${inst ? ',now' : ''} ${p.ver} amd64${inst ? ' [installed]' : ''}\n  ${p.desc}\n\n`);
      else ctx.out(`${p.name} - ${p.desc}\n`);
    }
    return 0;
  }

  function policy(ctx, names) {
    const sh = ctx.shell, s = Pkg.st(sh);
    if (!names.length) {
      ctx.out('Package files:\n');
      const srcs = Pkg.sourceLines(sh); let pr = 500;
      for (const x of srcs) for (const c of x.comps) ctx.out(` ${pr} ${x.url} ${x.suite}/${c} amd64 Packages\n     release v=22.04,o=Ubuntu,a=${x.suite.includes('updates') ? 'jammy-updates' : x.suite.includes('security') ? 'jammy-security' : 'jammy'},n=jammy,l=Ubuntu,c=${c},b=amd64\n     origin ${x.url.replace(/^https?:\/\//, '').replace(/\/.*/, '')}\n`);
      ctx.out('Pinned packages:\n');
      return 0;
    }
    for (const n of names) {
      const p = Pkg.db(n);
      if (!p) { ctx.err(`N: Unable to locate package ${n}\n`); continue; }
      const e = s.inst[n];
      const cand = p.newVer || p.ver;
      ctx.out(`${n}:\n  Installed: ${e && e.status === 'ii' ? e.ver : '(none)'}\n  Candidate: ${Pkg.available(sh, p) || e ? cand : '(none)'}\n  Version table:\n`);
      ctx.out(` ${e && e.ver === cand ? '***' : '   '} ${cand} 500\n        500 http://archive.ubuntu.com/ubuntu jammy-updates/${p.repo} amd64 Packages\n`);
      if (p.newVer) ctx.out(` ${e && e.ver === p.ver ? '***' : '   '} ${p.ver} 500\n        500 http://archive.ubuntu.com/ubuntu jammy/${p.repo} amd64 Packages\n`);
    }
    return 0;
  }

  async function apt(ctx, args, name) {
    const o = parseApt(args);
    o.raw = `${name} ${args.join(' ')}`.trim();
    const sub = o.pos.shift();
    o.apt = name === 'apt';
    switch (sub) {
      case 'update': return aptUpdate(ctx);
      case 'upgrade': case 'full-upgrade': case 'dist-upgrade': {
        const ups = Pkg.upgradable(ctx.shell).filter(p => !Pkg.st(ctx.shell).inst[p.name].held);
        const targets = ups.map(p => p.name);
        if (!targets.length) { ctx.out(READ + 'Calculating upgrade... Done\n0 upgraded, 0 newly installed, 0 to remove and ' + Pkg.upgradable(ctx.shell).length + ' not upgraded.\n'); return 0; }
        const heldKept = Pkg.upgradable(ctx.shell).filter(p => Pkg.st(ctx.shell).inst[p.name].held);
        const o2 = { ...o, pos: targets };
        if (heldKept.length) ctx.out('');
        const code = await aptInstall(ctx, targets, o2, name);
        if (!root(ctx)) return code;
        return code;
      }
      case 'install': case 'reinstall': return aptInstall(ctx, o.pos, o, name);
      case 'remove': case 'uninstall': return aptRemove(ctx, o, false);
      case 'purge': return aptRemove(ctx, o, true);
      case 'autoremove': case 'auto-remove': return aptAutoremove(ctx, o);
      case 'autoclean': case 'clean': if (!root(ctx)) { lockErr(ctx); return 100; } return 0;
      case 'list': return listPkgs(ctx, o);
      case 'search': return searchPkgs(ctx, o.pos, o);
      case 'show': case 'info': { let code = 0; for (const n of o.pos) code = showPkg(ctx, n) || code; return code; }
      case 'policy': return policy(ctx, o.pos);
      case 'depends': { for (const n of o.pos) { const p = Pkg.db(n); if (!p) { ctx.err(`E: No packages found\n`); return 100; } ctx.out(`${n}\n${p.depends.map(d => `  Depends: ${d}`).join('\n')}${p.depends.length ? '\n' : ''}`); } return 0; }
      case 'edit-sources': return 0;
      case 'moo': ctx.out('                 (__) \n                 (oo) \n           /------\\/ \n          / |    ||   \n         *  /\\---/\\ \n            ~~   ~~   \n...."Have you mooed today?"...\n'); return 0;
      case undefined: case 'help': case '--help': ctx.out('apt 2.4.12 (amd64)\nUsage: apt [options] command\n\napt is a commandline package manager and provides commands for\nsearching and managing as well as querying information about packages.\n\nMost used commands:\n  list - list packages based on package names\n  search - search in package descriptions\n  show - show package details\n  install - install packages\n  reinstall - reinstall packages\n  remove - remove packages\n  autoremove - Remove automatically all unused packages\n  update - update list of available packages\n  upgrade - upgrade the system by installing/upgrading packages\n  full-upgrade - upgrade the system by removing/installing/upgrading packages\n  edit-sources - edit the source information file\n'); return 0;
      default: ctx.err(`E: Invalid operation ${sub}\n`); return 100;
    }
  }
  const APT_MAN = 'apt - command-line package manager\n\nUsage:\n  sudo apt update              refresh the list of available packages\n  sudo apt install PKG...      install packages (add -y to skip the question)\n  sudo apt remove PKG...       remove packages, keep their configuration\n  sudo apt purge PKG...        remove packages AND their configuration\n  sudo apt autoremove          remove dependencies nothing needs any more\n  sudo apt upgrade             install newer versions of installed packages\n  apt search WORDS             search names and descriptions\n  apt show PKG                 details about a package\n  apt list [--installed|--upgradable]\n  apt policy PKG               installed and candidate versions';
  register('apt', (ctx, args) => apt(ctx, args, 'apt'), APT_MAN);
  register('apt-get', (ctx, args) => apt(ctx, args, 'apt-get'), 'apt-get - APT package handling utility -- command-line interface\n\nUsage: sudo apt-get update | install PKG | remove PKG | purge PKG | upgrade | autoremove\n(apt-get is the older, script-friendly form of apt.)');

  register('apt-cache', async (ctx, args) => {
    const o = parseApt(args); const sub = o.pos.shift();
    if (sub === 'search') return searchPkgs(ctx, o.pos, { apt: false });
    if (sub === 'show') { let code = 0; for (const n of o.pos) code = showPkg(ctx, n) || code; return code; }
    if (sub === 'policy') return policy(ctx, o.pos);
    if (sub === 'pkgnames') { ctx.out(window.PKGS.map(p => p.name).sort().join('\n') + '\n'); return 0; }
    if (sub === 'depends') { for (const n of o.pos) { const p = Pkg.db(n); if (!p) { ctx.err('E: No packages found\n'); return 100; } ctx.out(`${n}\n${p.depends.map(d => `  Depends: ${d}`).join('\n')}${p.depends.length ? '\n' : ''}`); } return 0; }
    if (sub === 'madison') { for (const n of o.pos) { const p = Pkg.db(n); if (p) ctx.out(`${p.name.padStart(12)} | ${p.newVer || p.ver} | http://archive.ubuntu.com/ubuntu jammy-updates/${p.repo} amd64 Packages\n`); } return 0; }
    ctx.err('Usage: apt-cache [search|show|policy|depends|madison|pkgnames] ...\n'); return 100;
  }, 'apt-cache - query the APT cache\n\nUsage: apt-cache search WORDS | show PKG | policy PKG | depends PKG | pkgnames');

  register('apt-mark', async (ctx, args) => {
    const sub = args[0]; const names = args.slice(1).filter(a => !a.startsWith('-'));
    const s = Pkg.st(ctx.shell);
    if (sub === 'showhold') { for (const [n, e] of Object.entries(s.inst).sort()) if (e.held) ctx.out(n + '\n'); return 0; }
    if (sub === 'showmanual') { for (const [n, e] of Object.entries(s.inst).sort()) if (e.status === 'ii' && !e.auto) ctx.out(n + '\n'); return 0; }
    if (sub === 'showauto') { for (const [n, e] of Object.entries(s.inst).sort()) if (e.status === 'ii' && e.auto) ctx.out(n + '\n'); return 0; }
    if (!['hold', 'unhold', 'auto', 'manual'].includes(sub)) { ctx.err('Usage: apt-mark [options] {auto|manual} pkg1 [pkg2 ...]\n'); return 1; }
    if (!root(ctx)) { lockErr(ctx); return 100; }
    for (const n of names) {
      const e = s.inst[n];
      if (!Pkg.db(n)) { ctx.err(`E: Unable to locate package ${n}\n`); return 100; }
      if (!e || e.status !== 'ii') { ctx.err(`E: Can not hold/unhold ${n}: package not installed\n`); continue; }
      if (sub === 'hold') { e.held = true; ctx.out(`${n} set on hold.\n`); }
      else if (sub === 'unhold') { e.held = false; ctx.out(`Canceled hold on ${n}.\n`); }
      else if (sub === 'auto') { e.auto = true; ctx.out(`${n} set to automatically installed.\n`); }
      else { e.auto = false; ctx.out(`${n} set to manually installed.\n`); }
    }
    Pkg.writeStatus(ctx.shell);
    return 0;
  }, 'apt-mark - show, set and unset various settings for a package\n\nUsage: sudo apt-mark hold PKG | unhold PKG | auto PKG | manual PKG\n       apt-mark showhold | showmanual | showauto\n\nA package on hold is never upgraded or removed automatically.');

  /* ----- dpkg ----- */
  function ownerOf(path) {
    for (const p of window.PKGS) {
      if (p.files.includes(path) || p.conf.includes(path)) return p;
      const base = path.split('/').pop(), dir = path.replace(/\/[^/]*$/, '');
      if (['/bin', '/usr/bin', '/sbin', '/usr/sbin'].includes(dir) && p.bins.includes(base)) return p;
    }
    return null;
  }
  register('dpkg', async (ctx, args) => {
    const sh = ctx.shell, s = Pkg.st(sh);
    const sub = args[0];
    const rest = args.slice(1);
    const flagRm = ['-r', '--remove', '-P', '--purge'].includes(sub);
    if (sub === '-l' || sub === '--list' || sub === '-W') {
      const pats = rest;
      let list = Object.entries(s.inst).map(([n, e]) => ({ p: Pkg.db(n), e })).filter(x => x.p);
      if (pats.length) {
        list = list.filter(x => pats.some(pt => new RegExp('^' + pt.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$').test(x.p.name)));
        if (!list.length) { ctx.err(`dpkg-query: no packages found matching ${pats[0]}\n`); return 1; }
      }
      list.sort((a, b) => a.p.name.localeCompare(b.p.name));
      const wN = Math.max(14, ...list.map(x => x.p.name.length + 0)), wV = Math.max(7, ...list.map(x => x.e.ver.length));
      ctx.out(`Desired=Unknown/Install/Remove/Purge/Hold\n| Status=Not/Inst/Conf-files/Unpacked/halF-conf/Half-inst/trig-aWait/Trig-pend\n|/ Err?=(none)/Reinst-required (Status,Err: uppercase=bad)\n||/ ${'Name'.padEnd(wN)} ${'Version'.padEnd(wV)} ${'Architecture'.padEnd(12)} Description\n+++-${'='.repeat(wN)}-${'='.repeat(wV)}-${'='.repeat(12)}-${'='.repeat(40)}\n`);
      for (const { p, e } of list) ctx.out(`${e.held ? 'hi' : e.status === 'ii' ? 'ii' : 'rc'}  ${p.name.padEnd(wN)} ${e.ver.padEnd(wV)} ${p.arch.padEnd(12)} ${p.desc}\n`);
      return 0;
    }
    if (sub === '-s' || sub === '--status') {
      let code = 0;
      for (const n of rest) {
        const p = Pkg.db(n); const e = s.inst[n];
        if (!p || !e) { ctx.err(`dpkg-query: package '${n}' is not installed and no information is available\nUse dpkg --info (= dpkg-deb --info) to examine archive files.\n`); code = 1; continue; }
        ctx.out(Pkg.stanza(sh, p, e) + '\n');
      }
      return code;
    }
    if (sub === '-L' || sub === '--listfiles') {
      const n = rest[0]; const p = Pkg.db(n);
      if (!p || !s.inst[n] || s.inst[n].status !== 'ii') { ctx.err(`dpkg-query: package '${n}' is not installed\nUse dpkg --info (= dpkg-deb --info) to examine archive files.\n`); return 1; }
      const files = ['/.', ...p.files, ...p.bins.map(b => '/usr/bin/' + b), `/usr/share/doc/${n}`, `/usr/share/doc/${n}/copyright`];
      ctx.out(files.join('\n') + '\n'); return 0;
    }
    if (sub === '-S' || sub === '--search') {
      let code = 0;
      for (const pat of rest) {
        const path = pat.startsWith('/') ? sh.fs.norm(pat, '/', '/') : pat;
        let o = pat.startsWith('/') ? ownerOf(path) : null;
        if (o && !s.inst[o.name]) o = null;
        if (!o) { ctx.err(`dpkg-query: no path found matching pattern ${pat}\n`); code = 1; continue; }
        ctx.out(`${o.name}: ${path}\n`);
      }
      return code;
    }
    if (sub === '-V' || sub === '--verify') {
      for (const n of (rest.length ? rest : Object.keys(s.inst))) {
        const p = Pkg.db(n); if (!p) continue;
        for (const f of p.conf) { const nd = sh.fs.lookup(f); if (nd && nd.type === 'file' && !/^# /.test(nd.content.split('\n')[0]) && nd.mtime > sh.startTime) ctx.out(`??5?????? c ${f}\n`); }
      }
      return 0;
    }
    if (sub === '--get-selections') { for (const [n, e] of Object.entries(s.inst).sort()) ctx.out(`${n.padEnd(40)}${e.held ? 'hold' : e.status === 'ii' ? 'install' : 'deinstall'}\n`); return 0; }
    if (sub === '--print-architecture') { ctx.out('amd64\n'); return 0; }
    if (sub === '--version') { ctx.out('Debian dpkg package management program version 1.21.1 ubuntu2.3 (amd64).\n'); return 0; }
    if (sub === '-p' || sub === '--print-avail') { for (const n of rest) { const p = Pkg.db(n); if (p) ctx.out(Pkg.stanza(sh, p, { ver: p.ver, status: 'ii' }).replace('Status: install ok installed\n', '') + '\n'); } return 0; }
    if (sub === '-C' || sub === '--audit') return 0;
    if (flagRm) {
      if (!root(ctx)) { ctx.err('dpkg: error: requested operation requires superuser privilege\n'); return 2; }
      const purge = sub === '-P' || sub === '--purge';
      for (const n of rest) {
        const p = Pkg.db(n); const e = s.inst[n];
        if (!p || !e) { ctx.err(`dpkg: warning: ignoring request to remove ${n} which isn't installed\n`); continue; }
        ctx.out(`(Reading database ... ${num(71000 + Object.keys(s.inst).length * 7)} files and directories currently installed.)\nRemoving ${n} (${e.ver}) ...\n`);
        await Pkg.setRemoved(sh, p, purge);
      }
      Pkg.writeStatus(sh); return 0;
    }
    if (sub === '-i' || sub === '--install') { if (!root(ctx)) { ctx.err('dpkg: error: requested operation requires superuser privilege\n'); return 2; } ctx.err(`dpkg: error: cannot access archive '${rest[0] || ''}': No such file or directory\n`); return 2; }
    ctx.err('Type dpkg --help for help about installing and deinstalling packages [*];\nUse \'apt\' or \'aptitude\' for user-friendly package management;\nType dpkg -Dhelp for a list of dpkg debug flag values;\nType dpkg --force-help for a list of forcing options;\nType dpkg-deb --help for help about manipulating *.deb files;\n');
    return 2;
  }, 'dpkg - package manager for Debian\n\nUsage: dpkg -l [PATTERN]     list packages        dpkg -s PKG    status/details of one package\n       dpkg -L PKG           files a package installed\n       dpkg -S /PATH         which package owns a file\n       sudo dpkg -r PKG      remove a package (prefer apt)');
  register('dpkg-query', async (ctx, args) => {
    const m = { '-l': '-l', '--list': '-l', '-W': '-l', '-s': '-s', '--status': '-s', '-L': '-L', '--listfiles': '-L', '-S': '-S', '--search': '-S' };
    return Commands.dpkg.fn(ctx, [m[args[0]] || args[0], ...args.slice(1)]);
  }, 'dpkg-query - a tool to query the dpkg database\n\nUsage: dpkg-query -l | -s PKG | -L PKG | -S PATH');

  /* ----- apt-file (a package of its own) ----- */
  register('apt-file', async (ctx, args) => {
    const sh = ctx.shell;
    const sub = args[0]; const pat = args[1];
    if (sub === 'update') { if (!root(ctx)) { ctx.err('E: Could not open lock file /var/lib/apt/lists/lock - open (13: Permission denied)\n'); return 100; } ctx.out('Hit:1 http://archive.ubuntu.com/ubuntu jammy InRelease\nReading package lists... Done\n'); return 0; }
    if (sub !== 'search' && sub !== 'find' && sub !== 'list' && sub !== 'show') { ctx.err('Usage: apt-file [search|list|update] PATTERN\n'); return 1; }
    const hits = [];
    for (const p of window.PKGS) {
      if (sub === 'list' || sub === 'show') { if (p.name === pat) for (const b of p.bins) hits.push([p.name, '/usr/bin/' + b]); continue; }
      const files = [...p.files, ...p.bins.map(b => '/usr/bin/' + b)];
      for (const f of files) if (f === pat || f.endsWith('/' + pat) || f.includes(pat)) hits.push([p.name, f]);
    }
    if (!hits.length) return 1;
    ctx.out(hits.map(([n, f]) => `${n}: ${f}`).join('\n') + '\n');
    return 0;
  }, 'apt-file - APT package searching utility\n\nUsage: apt-file search FILE    which package provides FILE (even if not installed)\n       apt-file list PKG\n       sudo apt-file update   download the file lists first');

  /* ----- add-apt-repository ----- */
  register('add-apt-repository', async (ctx, args) => {
    const sh = ctx.shell, fs = sh.fs;
    const remove = args.includes('-r') || args.includes('--remove');
    const yes = args.includes('-y') || args.includes('--yes');
    const targets = args.filter(a => !a.startsWith('-'));
    if (!targets.length) { ctx.err('Usage: add-apt-repository [options] repository\n'); return 1; }
    if (!root(ctx)) { ctx.err('Error: must run as root\n'); return 1; }
    const spec = targets.join(' ');
    const comps = ['main', 'restricted', 'universe', 'multiverse'];
    const f = fs.lookup('/etc/apt/sources.list');
    if (comps.includes(spec)) {
      const lines = f.content.split('\n');
      let changed = false;
      const out = lines.map(l => {
        const m = /^(#\s*)(deb\s+\S+\s+\S+\s+(.*))$/.exec(l);
        if (!remove && m && new RegExp('\\b' + spec + '\\b').test(m[3]) && !/^#\s*deb-src/.test(l)) { changed = true; return m[2]; }
        if (remove && /^deb\s/.test(l) && new RegExp('\\b' + spec + '\\b').test(l)) { changed = true; return '# ' + l; }
        return l;
      });
      f.content = out.join('\n'); f.mtime = Date.now();
      if (!changed) { ctx.out(`'${spec}' distribution component is already ${remove ? 'disabled' : 'enabled'} for all sources.\n`); return 0; }
      ctx.out(`'${spec}' distribution component ${remove ? 'disabled' : 'enabled'} for all sources.\n`);
      aptUpdate(ctx);
      return 0;
    }
    const m = /^ppa:([\w.-]+)\/([\w.-]+)$/.exec(spec);
    if (m) {
      const file = `/etc/apt/sources.list.d/${m[1]}-ubuntu-${m[2]}-jammy.list`;
      if (remove) { fs.remove(file); ctx.out(`Repository: 'deb https://ppa.launchpadcontent.net/${m[1]}/${m[2]}/ubuntu/ jammy main'\nRemoving repository.\n`); return 0; }
      ctx.out(`Repository: 'deb https://ppa.launchpadcontent.net/${m[1]}/${m[2]}/ubuntu/ jammy main'\nDescription:\nPPA for ${m[2]}\nMore info: https://launchpad.net/~${m[1]}/+archive/ubuntu/${m[2]}\n`);
      if (!yes) { ctx.out('Press [ENTER] to continue or Ctrl-c to cancel.\n'); await ctx.term.readLine(''); }
      ctx.out('Adding repository.\n');
      fs.writeFile(file, `deb https://ppa.launchpadcontent.net/${m[1]}/${m[2]}/ubuntu/ jammy main\n# deb-src https://ppa.launchpadcontent.net/${m[1]}/${m[2]}/ubuntu/ jammy main\n`, { owner: 'root', group: 'root', mode: 0o644 });
      aptUpdate(ctx);
      return 0;
    }
    if (/^deb\s/.test(spec)) {
      const file = '/etc/apt/sources.list.d/archive_uri-' + spec.replace(/[^\w]+/g, '_').slice(0, 40) + '.list';
      if (remove) { fs.remove(file); return 0; }
      fs.writeFile(file, spec + '\n', { owner: 'root', group: 'root', mode: 0o644 }); ctx.out(`Repository: '${spec}'\nAdding repository.\n`); aptUpdate(ctx); return 0;
    }
    ctx.err(`Error: '${spec}' invalid\n`); return 1;
  }, 'add-apt-repository - add or remove an APT repository\n\nUsage: sudo add-apt-repository [-y] [-r] COMPONENT|ppa:USER/NAME\n  sudo add-apt-repository multiverse     enable the multiverse component (then apt update)\n  sudo add-apt-repository ppa:user/name  add a personal package archive\n  sudo add-apt-repository -r ...         remove it again');
})();

/* ============ "command not found, but can be installed with" ============ */
(function () {
  const runCommand = Shell.prototype.runCommand;
  Shell.prototype.runCommand = async function (ctx, argv) {
    const name = argv[0];
    if (name && !/\//.test(name)) {
      const pkg = Pkg.missingCmd(this, name);
      if (pkg) { ctx.err(`Command '${name}' not found, but can be installed with:\n\nsudo apt install ${pkg}\n`); return 127; }
    }
    return runCommand.call(this, ctx, argv);
  };
  // packages whose commands have no real implementation yet get a polite stub once installed
  const stub = (name, msg) => register(name, async (ctx, args) => {
    if (args[0] === '--version' || args[0] === '-V' || args[0] === '-v') { ctx.out(msg.version + '\n'); return 0; }
    ctx.out(msg.run + '\n');
    return 0;
  }, `${name} - ${msg.desc}`);
  for (const [n, m] of Object.entries({
    tmux: { version: 'tmux 3.2a', run: 'open terminal failed: not a terminal  (this lab terminal cannot show full-screen programs; tmux -V proves it is installed)', desc: 'terminal multiplexer' },
    htop: { version: 'htop 3.0.5', run: 'htop is installed, but a full-screen viewer cannot run in this lab terminal. Try: top', desc: 'interactive process viewer' },
    git: { version: 'git version 2.34.1', run: 'usage: git [--version] [--help] <command> [<args>]', desc: 'distributed version control' },
    jq: { version: 'jq-1.6', run: 'Usage:\tjq [OPTIONS] FILTER [FILES...]', desc: 'JSON processor' },
    ncdu: { version: 'ncdu 1.15.1', run: 'ncdu is installed, but this lab terminal cannot show its interface. Try: du -sh *', desc: 'disk usage viewer' },
    whois: { version: 'Version 5.5.13', run: 'Usage: whois [OPTION]... OBJECT...', desc: 'WHOIS client' },
    vim: { version: 'VIM - Vi IMproved 8.2', run: 'VIM - Vi IMproved 8.2', desc: 'Vi IMproved' },
    unrar: { version: 'UNRAR 6.11 freeware', run: 'UNRAR 6.11 freeware      Copyright (c) 1993-2022 Alexander Roshal\n\nUsage:     unrar <command> -<switch 1> -<switch N> <archive> <files...>', desc: 'RAR extractor' },
    ftp: { version: 'ftp (Ubuntu) 20210827', run: 'Usage: ftp [-46pinegvd] [host [port]]', desc: 'file transfer client' },
    telnet: { version: 'telnet 0.17', run: 'telnet: usage: telnet [-4] [-6] [-8] [-E] [-L] [-S tos] [-a] [-c] [-d] [-e char] [-l user]\n\t[-n tracefile] [ -b addr ] [-r] [host-name [port]]', desc: 'telnet client' },
  })) if (!Commands[n]) stub(n, m);
})();
