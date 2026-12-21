---
title: "Filesystems and VFS — The Frontier of the Kernel — VI"
description: "Study of VFS, path resolution, classic and modern mounts, ext4, tmpfs, overlay, page cache, permissions, consistency across cuts and notifications, with comparison between kernels and the Kavrion case."
keywords: ["VFS", "path resolution", "mounts", "openat2", "ext4", "journaling", "tmpfs", "overlayfs", "page cache", "xattrs", "inotify", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 6
categories: ["Technology", "Research", "Operating systems", "Filesystems"]
image: "/images/blog/nucleo-frontera-6.webp"
---

# Filesystems and VFS — The Frontier of the Kernel — VI

## Summary

This part studies VFS and its objects, path resolution and its escape controls, the classic mount API and the new descriptor-based API, mount namespaces and propagation. It reviews filesystem families (ext4, tmpfs, devfs/devpts, procfs, sysfs, cgroup2, overlay, 9p, vfat), consistency and journaling across cuts, page cache and writeback, permissions, xattrs, notifications and observability. Ferrix, Ferrite, Rux, Zinnia, Asterinas and other kernels are compared (2026-12-18 snapshot), with a bounded case study on Kavrion (2026-12-20 cut-off).

## 1. VFS objects and operation contract

VFS separates names from storage and coordinates path resolution, permissions, stacked mounts and `bind`, page cache, `mmap`, locks (`flock`, POSIX/OFD), `fsync`/`sync`, `statfs` and notifications. It concentrates ABI details (`statx`, `O_*` flags, `errno`, dentry types, `renameat2`, xattrs), so a VFS failure is observed as a userspace incompatibility.

| Object | Responsibility |
|---|---|
| Superblock / mount | mounted filesystem, options, identity and lifecycle |
| Inode | metadata, type, permissions, size and operations |
| Dentry | directory entry and name resolution cache |
| File | open instance: inode, offset, flags and access mode |
| Mount | relationship between mount point, FS root and mount table |
| Path | resolution result with escape protection |

Linux and POSIX kernels use inode, dentry, file and superblock with descriptor tables; handles-with-rights models (Ferrix with nine objects, Scarlet) reuse common objects across ABIs. Ferrix and vibeOS unify anonymous memory, page cache, shm and DMA in a `Vmo`; Rux uses almost lockless path walk and negative dentries; Zinnia organizes VFS modularly.

## 2. Path resolution and path walk security

Resolution traverses the path component by component, applies `.` and `..`, expands symlinks with a jump counter and crosses mount points. Length limits (4 KiB in Kavrion's current configuration, like `PATH_MAX` on Linux) and depth bound cost and recursion. `O_NOFOLLOW` rejects a final symlink, `O_PATH` obtains a descriptor for path operations without opening the file and `openat2` supports `RESOLVE_*` (`BENEATH`, `IN_ROOT`, `NO_SYMLINKS`, `NO_MAGICLINKS`, `NO_XDEV`, `CACHED` on Linux) to confine resolution or prohibit jumps. `chroot` or namespace escapes are verified, and magic symlinks (`/proc/<pid>/ns/*`, `/proc/self/fd/*`) demand care with `O_NOFOLLOW` and `readlink`.

The name cache combines performance and correctness. Rux uses almost lockless path walk with typed claims (`WalkClaim`) in per-CPU reader banks, publication of another bank by writers and deferred release; negative dentries are remembered against the parent's generation. Kavrion maintains a per-mount `dir_cache` (LRU of 16.384 entries, `Hit`/`Absent`) invalidated on `create`, `mkdir`, `unlink`, `rmdir`, `symlink`, `hard_link` and `rename`, and an `inode_cache` with `Weak<InodeSlot>`. Every mutation must invalidate the affected entries; a failure produces intermittent errors. Ferrite uses dcache and `epoll` callbacks; Zinnia found frictions with `dyn Trait`/vtables and interior mutability.

## 3. Mounts, new API and namespaces

The classic API is based on `mount(2)` and `umount2`: `bind` and recursive `bind`, `remount`, `move`, *overmount* and *detach* with `MNT_DETACH`; `pivot_root` and `chroot` change the root. The new API replaces names with descriptors: `fsopen` opens the filesystem context, `fsconfig` sets options, `fsmount` creates a detached mount, `move_mount` attaches it to the tree, and `open_tree`, `fspick` and `mount_setattr` clone, select and change attributes without races with the name. systemd and containers require at least `tmpfs`, `sysfs`, `proc`, `ext4`, `overlay` and `cgroup2`, and `/proc/self/mountinfo` with IDs coherent with `statx`, options and propagation. Pseudo-filesystems must not be forced read-only if systemd needs to write; `statx` must report `STATX_ATTR_MOUNT_ROOT` and coherent `st_dev`/`st_rdev`.

Mount namespaces (`unshare(CLONE_NEWNS)`, `setns`) isolate the tree per process and are visible in `/proc/<pid>/ns/mnt`; `shared`, `slave`, `private` and `unbindable` propagation is advanced maturity and, if missing, an honest error is returned. Ferrix designed namespaces from the start; Asterinas implements propagation, the new API, overlayfs and virtio-fs with xfstests. Kavrion covers classic mounting and `fsopen`/`fsconfig`/`fsmount`/`move_mount`, with `open_tree`/`fspick`/`mount_setattr` according to the code, real mnt/UTS namespaces and the rest with `EINVAL`/`ENOSYS`; `open_tree_attr` (467) is benignly unimplemented and propagation remains pending.

## 4. Filesystem families

| FS | Function | Notes and comparison |
|---|---|---|
| ext4 | disk, optional journal | extent trees, xattrs/ACL, `fsync`; Ferrite and Rux with JBD2; Rux with htree and checksums |
| tmpfs | in-memory files | shm, `/tmp`, `/run`; coherent with `mmap` and writeback |
| devfs / devpts | nodes and PTYs | `/dev` and UNIX98 PTYs; udev depends on sysfs and `uevent` |
| procfs / sysfs | kernel-userspace interface | `/proc/<pid>`, `mountinfo`, `ns`; buses, classes and `uevent` |
| cgroup2 | control and accounting | control files, events, CPU accounting |
| overlay | RO + RW upper layer | `copy-up`, whiteouts, xattrs, page cache coherence |
| 9p | virtio sharing | lab and host, RO/RW |
| vfat | FAT32 for the ESP | boot updates |
| btrfs / LUKS | COW and encryption | Ferrix btrfs RW in ring 3; LUKS outside the MVP |

Pseudo-filesystems are ABI surface: udev, logind, NetworkManager and systemd read and write sysfs, procfs and cgroup2, and their attributes and permissions matter like those of a disk FS. Overlay boots a live system without modifying the medium (RO base on tmpfs/erofs/squashfs and writable upper layer), but real persistence requires a writable device and proven recovery; its tests are creation, modification and deletion in the upper layer, rename across layers, hardlinks, permissions, xattrs, nested mounts and xfstests. vfat covers the ESP and KBI updates.

Ferrix demonstrates btrfs RW from a disk driver in ring 3 with log tree replay and `btrfs check` after hundreds of QEMU cuts; Ferrite covers ext4 with JBD2, FAT32 and tmpfs/procfs/sysfs; Rux, ext4 with htree, checksums and jbd2; Asterinas, overlayfs and virtio-fs with xfstests; DragonOS includes FUSE.

## 5. Consistency, journaling and ext4-ro

Journaling records metadata transactions in a log before applying them, so that after a cut the replay recovers committed ones and discards incomplete ones; JBD2 is ext4's mechanism. Without a journal, metadata writes are not atomic and a power-cut can leave the FS inconsistent: it is a scope decision, not a production property. Durability is demonstrated experimentally: killing QEMU at random times during writes and checking `e2fsck` and the mount, verifying `fsync` of files and directories, checking atomicity and visibility of `rename` after the cut and, if there is a journal, testing replay. External tools (`e2fsck`, `btrfs check`, `xfs_io`) serve as an independent oracle.

Ferrite implements ext4 with JBD2 replay; Rux uses ext4 with extent trees, htree, checksums and jbd2 and subjects it to xfstests; Ferrix uses btrfs with log tree replay and verification with `btrfs check` after hundreds of QEMU cuts; Asterinas uses xfstests for overlayfs and virtio-fs. Kavrion separates `libs/ext4-ro`, a pure host-testable parser (`readdir_inode(ino)`, bounded read/write, no kernel dependencies), which does not replace tests of RW ext4; its ext4 without a journal is detailed in the case study.

## 6. Page cache, mmap and writeback

The page cache indexes 4 KiB pages by `(inodo, offset)` and serves `read`, `write`, `mmap`, `tmpfs` and shared memory. A write in `tmpfs` or in a mapped file must be visible to `read` and to other mappings, and `msync`/`munmap` must respect the contract. DMA buffers or device mappings pin unreclaimable pages; under pressure, clean ones are discarded and dirty ones are written or retained. Dirty-write watermarks and writeback prevent exhausting memory, and metadata caches (dentries and inodes) dominate boot in systems with thousands of files: their invalidation matters as much as their hit rate.

Ferrix and vibeOS unify anonymous memory, page cache, shm and DMA in a `Vmo`: a block driver fills the same object that serves the page cache, without copies. Rux maintains a global page cache with LRU, reverse mappings, `kswapd`, swap in PTEs, huge pages, OOM and memory cgroup. In Kavrion the global page cache uses an LRU `BTreeSet<(last_used, Key)>` (`O(log n)`), 4096 pages (16 MiB) and bypass for reads ≥128 KiB; `tmpfs` supports `MAP_SHARED|PROT_WRITE` with pins, shared PTEs and writeback on `munmap`, exit or `msync`.

## 7. Permissions, xattrs, locks and notifications

Permissions are checked at the point of use and not only on open: read, write and execute, owner/group/others, capabilities, `setuid`/`setgid`, *sticky bit* and mount flags (`ro`, `nosuid`, `nodev`, `noexec`, `nosymfollow`). xattrs (`getxattr`/`setxattr`/`listxattr`/`removexattr`) carry `security.capability` for file capabilities and POSIX ACLs; udev and logind depend on ACLs and xattrs being complete at the points they use. Locks (`flock`, POSIX/OFD) need a stable inode key for non-regular files (`/dev/console`, FIFOs, chardevs), and a FIFO opened `O_RDWR` (`PipeDual`) is necessary for `dm-event`.

Notifications rely on real `inotify`, with key `(fs_id, ino)` and semantics of `CLOSE_WRITE`, `MOVED_FROM`/`MOVED_TO`, `DELETE_SELF` and `IGNORED`, used by editors, file managers and alternatives to udev. `cgroup2` synthesizes `IN_MODIFY` on changes to `procs`, `threads` and `freeze`, and `DELETE_SELF`/`IGNORED` on `rmdir`; `fanotify` remains outside the MVP. Integration with `poll`/`epoll` must wake when an event arrives, the end is closed or the resource changes.

## 8. Observability, tests and gaps

Observability starts in the serial kernel logs (`kernel: enosys`, `panic`, `oops`, `I/O error`, `corrupt`, `failed`) and continues in the guest with `mount`, `findmnt`, `df`, `stat`, `lsattr`, `getfattr`, `fsck.ext4` (offline only), `dmesg` and `journalctl -k`. Host tests cover parsers, extents, checksums and on-disk structures (`cargo test -p kernel-fs --offline`, `cargo test -p ext4-ro --offline`); smokes cover `fsmeta`, `9p`, `nvme`, `virtio`, partitions, persistence, overlay, `filemap` and PTY. The next level is tracing (tracefs, kallsyms, kprobes, sysrq, wchan, lockup detectors) and on-disk fuzzing.

Typical gaps are differential suites (`xfstests`, FS LTP), power-cut and controlled corruption tests, complete propagation and new API, complete ACL/xattrs, vfat at runtime and fine policies for reclaim, swap and accounting.

## 9. Case study: Kavrion and X

| FS | Status | Notes |
|---|---|---|
| ext4 | RW, without journal | extent trees, symlinks, xattrs/ACL/`security.capability`, `fsync`/`statfs`, `mknod`; persistence verified in QEMU |
| tmpfs | RW | writable `MAP_SHARED` with pins and shared PTEs, writeback on `munmap`/exit/`msync`, without a fixed 64 MiB ceiling |
| devfs / devpts | RW | block/character nodes, symlinks, `/dev/tty0`, `/dev/null`, `/dev/zero`, `/dev/random`; UNIX98 PTYs |
| procfs / sysfs | dynamic | `/proc/<pid>`, `self`, `fdinfo`, `maps`, `mountinfo`, `ns`, `sys/kernel`; buses/classes, `uevent` and cgroup2 hooks |
| cgroup2 | partial/mature | control files, synthetic `cgroup.events`, CPU accounting; stats and controllers evolving |
| overlay | available | persistence and live; tests for copy-up, whiteouts and xattrs missing |
| 9p (virtio) | RO/RW | virtio client; lab and host |
| vfat | driver for ESP | no runtime mount in the historical kernel |
| btrfs / LUKS | outside the MVP | do not promise them without design and crash tests |

Kavrion's ext4 is the MVP root and works without a journal; it preserves uid/gid/mode/times/nlink, xattrs/ACL/`security.capability`, `mknod`, `fsync`/`sync` and `statfs`, with persistence verified in QEMU. It uses a 16.384-entry LRU `dir_cache` (`Hit`/`Absent`) invalidated on `create`, `mkdir`, `unlink`, `rmdir`, `symlink`, `hard_link` and `rename`, `inode_cache` with `Weak<InodeSlot>`, `MountContext` in `inode.rs`, read-ahead of 8 blocks (32 KiB) and a 2 MiB block cache. Its local measurements lowered `stat /usr/bin/ls` from 1,004 to 0,068 ms and `scandir+stat /usr/bin` from 1.365,6 to 186,7 ms. Overlay is used for persistence and live (read-only base and writable upper), with copy-up, whiteouts, xattrs and page cache coherence as areas to test; on tmpfs/erofs/squashfs it boots without modifying the medium, but real persistence needs a writable device and proven recovery.

Declared gaps: (1) ext4 with JBD2 journal or recovery policy; (2) local xfstests/FS LTP for VFS, ext4, overlay, tmpfs and xattrs; (3) power-cut and controlled corruption tests; (4) mount propagation and complete new API (`open_tree`, `move_mount`, `mount_setattr`); (5) complete ACL/xattr for udev/logind/journald; (6) FAT32/vfat at runtime for `x kernel list` and KBI updates; (7) fine reclaim, swap and memory accounting.

## Conclusions

VFS and filesystems concentrate a good part of observable compatibility: paths without escapes, mounts with precise semantics, coherence between page cache, `mmap` and writeback, permissions at the point of use and real notifications. Durability is demonstrated with journaling and power-cut tests, not with the presence of a filesystem in the support table; Ferrix, Ferrite, Rux and Asterinas illustrate different levels of that evidence. In Kavrion, ext4 without a journal, overlay without copy-up tests, incomplete mount API and gaps in xattrs and reclaim delimit a functional MVP that does not yet promise production durability.

---

*Series «The Frontier of the Kernel»: [index](../introduccion-y-metodo/) · previous: [Security and isolation — The Frontier of the Kernel — V](../seguridad-y-aislamiento/) · next: [Networking, drivers and hardware — The Frontier of the Kernel — VII](../red-drivers-y-hardware/).*
