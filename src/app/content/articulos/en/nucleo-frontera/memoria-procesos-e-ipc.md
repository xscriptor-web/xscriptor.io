---
title: "Memory, processes and IPC — The Frontier of the Kernel — IV"
description: "Study of physical and virtual memory, page cache and writeback, processes, signals, scheduling, synchronization, IPC and namespaces in kernels; protections, limits and the Kavrion case."
keywords: ["memory management", "paging", "page cache", "processes and threads", "signals", "CPU scheduling", "futex", "epoll", "AF_UNIX", "namespaces", "cgroups", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 4
categories: ["Technology", "Research", "Operating systems", "Memory"]
image: "/images/blog/nucleo-frontera-4.webp"
---

# Memory, processes and IPC — The Frontier of the Kernel — IV

## Summary

This part reviews the subsystems that sustain process execution: physical and virtual allocators, page tables, VMAs, page cache, writeback and memory pressure; protections such as W^X, SMEP/SMAP/UMIP, guard pages, recoverable faults and KASLR/ASLR; process and thread creation, ELF loading, signals and `siginfo`; scheduling, synchronization and IPC with their semantics rules; and namespaces, cgroups and sandbox. Ferrite, Rux, Ferrix, Zinnia, Moss and other kernels are compared, and the Kavrion case is bounded with its limits and observed values. External data: 2026-12-18 snapshot; Kavrion: 2026-12-20 cut-off.

## 1. Physical memory: early allocator, frames and heap

The early allocator reserves pages for tables, stacks and minimal structures with a bump or physical lists, and is released once the frame allocator comes into service. This operates on 4 KiB pages and higher-order blocks: the buddy algorithm splits and merges contiguous blocks, with lists per order and per zone (`DMA32` and `NORMAL` on x86_64 with high memory). Per-CPU pages reduce lock contention; Rux combines buddy, per-CPU `pagesets` and per-zone allocation, and Ferrite and Ferrix use buddy with heap.

On top of the frames the kernel heap is built with slab/slub-like caches by size or type. Allocations must be fallible: a memory failure on a kernel path propagates a typed error, it does not panic. Rux adds slab with `magazine` and documents 16 KiB stacks with a guard page; Asterinas concentrates scalable memory in `CortenMM`. Large objects need a controlled heap: Zinnia's kernel stacks reached ≥28 KiB and up to 128 KiB in debugging, which illustrates the risk of large stacks.

## 2. Virtual memory: tables, VMAs and page cache

Each process owns an address space translated by four-level page tables on x86_64 (PML4, PDPT, PD and PT), with 2 MiB or 1 GiB huge pages when convenient. The kernel shares its own high half or a direct map, and each user mapping is described by a VMA that fixes range, permissions, backing and growth policy. `brk`, `mmap`, `munmap`, `mprotect`, `mremap` and `madvise` modify that set; Ferrite organizes VMAs in a B-tree.

Memory is allocated on demand: the first access triggers a page fault that installs the frame, and the copy-on-write of `fork` shares read-only pages until a write separates them. Refcounts and pins must be exact: a page mapped, pinned for DMA or integrated in the page cache cannot be reclaimed while in use. Ferrix and vibeOS unify anonymous memory, page cache, shared memory and DMA buffers in a `Vmo` object; Rux maintains a global page cache with reverse mappings, `kswapd`, swap in PTEs, huge pages, OOM and memory cgroup. An incorrect pin silently corrupts `mmap`, page cache and DMA.

## 3. Memory protections and recoverable faults

The base policy is W^X: a page cannot be writable and executable at the same time, except for a JIT that explicitly manages the permission change on private anonymous memory. The direct map is not mapped executable, the kernel text is read-only and executable, and data is read-only or non-executable. SMEP, SMAP, UMIP and NX prevent the kernel from executing or reading user memory outside the copy routines, which validate range and overflow. Guard pages separate kernel stacks and critical mappings.

A fault in a copy from or to userspace must return `-EFAULT` to the process and never bring down the kernel; it is the counterpart of not trusting user pointers. KASLR and ASLR only count if they are active and verified against the current code, not by old documentation. Ferrix documents a *higher-half* VM with W^X and OchraOS sets KASLR and W^X as explicit goals; they are controls that are checked.

## 4. Page cache, writeback and consistency

The page cache indexes 4 KiB pages by `(inodo, offset)` and serves reads, `mmap`, `tmpfs` and shared memory. A global LRU with bypass for large reads unloads streaming, and dirty-page watermarks trigger writeback so as not to exhaust memory. Shared and writable `tmpfs` needs writeback on `munmap`, process exit or `msync`; consistency between `read`, `write`, `mmap` and `fsync` is a userspace contract.

Under pressure, reclaim evicts clean pages, writes dirty ones and, if it exists, resorts to swap; the OOM killer acts when there is no way out. Rux incorporates kswapd, swap and OOM; Ferrite and Ferrix maintain basic reclaim and prioritize filesystems with replay. Durability depends on the filesystem: Ferrite uses ext4 with JBD2 replay, Ferrix btrfs with log tree and `btrfs check` after cuts, and Rux ext4 with checksums and jbd2. An ext4 without a journal leaves metadata potentially inconsistent in the face of a power-cut; promising durability requires a journal or a proven recovery policy.

## 5. Processes, threads, ELF and signals

A process brings together an address space, descriptor table and credentials; threads share those resources totally or partially according to `clone`. `clone`/`clone3` accept `CLONE_VM`, `CLONE_FILES`, `CLONE_THREAD`, `CLONE_SIGHAND` and other flags, with `pidfd`; `fork`, `vfork`, `execve`, `wait4`/`waitid` (including `P_PIDFD`) complete the cycle. TLS uses the thread's segment base, and credentials and priorities can be per process or per thread. 
`execve` replaces the image: static ELF64, PIE and static-PIE (`ET_DYN` with bias), dynamic with `PT_INTERP`, full `auxv` and aligned initial stack. Standard and real-time signals use `siginfo`, `SA_SIGINFO`, `SA_ONSTACK`, `SA_RESTART`, alternate stack, `rt_sigreturn`, `rt_sigqueueinfo`/`rt_tgsigqueueinfo`, `alarm`, `setitimer` and `signalfd`. Masks and pending signals are per thread; `/proc/<pid>/status` must publish real `SigPnd`, `ShdPnd`, `SigBlk`, `SigIgn` and `SigCgt`, on which systemd, journald, udev and NetworkManager depend. Delivery is authorized by UID and capabilities, and a signal interrupts a blocking syscall with `EINTR` or restarts it according to `SA_RESTART`.

## 6. Scheduling, time and synchronization

Without preemption, a loop in userspace blocks the machine. A general scheduler combines classes: stop, deadline (EDF/CBS) for deadlines, real-time FIFO/RR, fair of the EEVDF or CFS type and idle. Rux uses a global queue with five classes without migration; Ferrite uses per-CPU run queues with work stealing, tickless and hybrid P/E topology; Ferrix distributes Throughput, SoftRt and HardRt domains, with switching at a quiescence point and stealing only in Throughput; Moss brings EEVDF to UP and SMP with IPIs.

On SMP, run queues, balancing, affinity, migration, reschedule IPIs and TLB shootdown are needed; without those pieces, a design labeled SMP behaves like UP under load. Synchronization distinguishes spinlocks for short sections, mutexes and semaphores for blockable paths, `futex` with priority inheritance, and RCU or seqlocks for frequent reads. Rux encodes lock keys, typed timers and per-CPU data in types; Ferrite uses lockdep at runtime; Moss prevents by types holding a spinlock across `.await`; Loom and SPIN model primitives.

Evaluation measures `pick` latency, runqueue lock hold, context switch, wakeup latency and `cyclictest` p99 with 1, 4, 8 or 24 CPUs. As a measured reference, Rux publishes `pick` of 89–98 ns, lock hold of 241–273 ns and context switch of 1,23 µs; other projects' figures serve to design one's own measurement. Time relies on calibrated TSC, HPET or LAPIC, with deadline timers and real `nanosleep`.

## 7. IPC and waiting mechanisms

| Mechanism | Key semantics | Frequent errors |
|---|---|---|
| Pipes and FIFOs | `pipe2`, `O_NONBLOCK`, `O_RDWR`; EOF, `EPIPE` | Not waking on closing the other end; forgetting `O_RDWR` for `dm-event` |
| `futex` | Wait and wake, PI, robust list | Lost wakeup or mishandled spurious wake; basis of glibc and compositors |
| `eventfd`, `timerfd`, `signalfd` | Counter, deadline and mask integrated with `poll`/`epoll` | Needed by libwayland, GLib, systemd and Qt |
| `epoll`/`poll` | Level and edge (`EPOLLET`, `EPOLLONESHOT`) | Waking too much due to unrelated activity; not waking on signal or close |
| `memfd_create` | Shared anonymous memory with sealing | Shallow sealing; used by `wl_shm` and D-Bus |
| AF_UNIX | Stream, datagram, seqpacket, abstract sockets | `SCM_RIGHTS` must share the real object, not duplicate the number |
| Netlink | `ROUTE`, `GENERIC`, uevent; ACK and dumps | Incorrect `nlmsg_pid` and padding break iproute2 |

Completions of blocking operations must be associated with the logical resource —the thread group leader— and not with the calling thread; `poll`, `epoll` and deadlines depend on that invariant. In AF_UNIX, `SO_PASSCRED`, `SO_PEERCRED` and `SO_PASSPIDFD` are critical for D-Bus and systemd, and `SIOCOUTQ` cannot return `ENOTTY`. Duplicated descriptors share the underlying object; `SCM_RIGHTS` transfers a reference to that object, so closing the sender does not invalidate the received descriptor.

## 8. Namespaces, cgroups and sandbox

Namespaces isolate system views: mount, UTS, PID, network, IPC, user, cgroup and time, visible in `/proc/<pid>/ns/*` and manipulable with `unshare`/`setns`. The mount namespace manages propagation; the PID namespace turns its init into a reaper; the network namespace provides interfaces and veth; the user namespace maps UID and GID. cgroup2 unifies the hierarchy into CPU, memory, PID and I/O controllers, with control files and delegation. A change in `procs`, `threads` or `freeze` emits a synthetic `IN_MODIFY`, and `rmdir` produces `DELETE_SELF`/`IGNORED`.

The sandbox combines seccomp BPF, capabilities and `securebits`, file capabilities, VFS permissions (`noexec`, `nodev`, `nosymfollow`), `openat2` with `RESOLVE_*`, chroot and device isolation through IOMMU. Ferrix's lesson is to design namespaces from the start; adding global tables without that plan forces tracking them afterwards. Rux integrates memory cgroup and DragonOS covers namespaces, netns and veth, while Asterinas validates overlay and virtio-fs with xfstests.

## 9. Case study: Kavrion, limits and observed values

Kavrion documents explicit per-process and per-object limits, reviewed against the current code because old documentation differs:

| Parameter | Current or documented value |
|---|---|
| High user region | 1 GiB in the current code (old documentation: 256 MiB) |
| `MAX_VMAS` | 1024 (old documentation: 256) |
| Processes and descriptors | 2048 processes; 4096 descriptors per process |
| Path length | 4 KiB |
| UEFI heap | 512 MiB in recent evolution (initial design: fixed 64 MiB arena) |
| Global page cache | 4096 pages = 16 MiB by default; bypass for reads ≥128 KiB |
| ext4 caches | 16.384-entry LRU `dir_cache`; read-ahead of 8 blocks/32 KiB; block cache of 2 MiB |

Physical memory uses buddy with orders 0..10 (4 KiB..4 MiB), `DMA32`/`NORMAL` zones and slab/slub-like heap with fallible allocations; virtual memory uses four-level tables with 2 MiB/1 GiB huge pages, VMAs with permissions, COW and demand paging. The global page cache uses an LRU with `BTreeSet<(last_used, Key)>` of `O(log n)` cost; `tmpfs` supports `MAP_SHARED|PROT_WRITE` with pins, shared PTEs and writeback on `munmap`, exit or `msync`. `brk` shrink frees completely free pages, a necessary correction after a heap corruption case in PID 1, and `mremap` covers the Mesa and LLVM dependency. Protections: W^X, non-executable direct map, SMEP/SMAP/UMIP/NX, guard pages and recoverable faults; KASLR/ASLR, to be checked against the code. Reclaim and OOM are basic; swap and advanced policies remain outside the MVP.

The scheduler's historical focus is UP (`-smp 1`) with preemptive fair scheduling; the base supports SMP and APs, but the mature multi-CPU scheduler, IPIs, TLB shootdown and RCU remain as debt. TSC is calibrated against PIT and is readable with interrupts disabled, with LAPIC calibration and real POSIX timers and `nanosleep`. As a reference, `getpid` was measured at ~0,66 µs in QEMU against a target of <1 µs, and `cyclictest` p99 <1 ms in QEMU is a design goal. Pending console, `poll`/`epoll` and deadline operations are indexed by the group leader's slot (`resource_slot_for`): associating them with the calling thread caused GLib and NetworkManager crashes and false `POLLNVAL`. Changes in `process/pending/{complete,deadline}.rs` require regression tests. `PipeDual` covers `O_RDWR` for `dm-event`; `signalfd`, `eventfd`, `timerfd`, `epoll`, `memfd` and AF_UNIX sustain the session stack.

In namespaces, mount and UTS are real and visible in `/proc/<pid>/ns/{mnt,uts}`; the rest return honest `EINVAL`/`ENOSYS` until a real need exists. cgroup2 resides in `kernel-fs/src/cgroup2`, with files, `cgroup.events` (synthetic `IN_MODIFY`, `DELETE_SELF`/`IGNORED`) and CPU accounting. The sandbox uses seccomp BPF, file capabilities, ambient, securebits, VFS permissions and `openat2`; PID, user, network and IPC, `ptrace` and strong isolation remain outside the minimum. ext4 without a journal leaves a power-cut risk that must be tested before promising durability.

## Conclusions

Memory, processes and IPC depend on invariants: exact pins and refcounts, page cache coherent with `mmap` and writeback, signals with real state, preemptive scheduling with run queues and IPIs, and waits associated with the resource. Protections only count if they are verified, and consistency depends on journaling and cut tests. The comparison shows different solutions —global queue versus run queues, time domains, unified `Vmo`, async— and none replaces latency measurement and stress with multiple CPUs. In Kavrion, the UP focus, partial namespaces and the absence of journal or swap leave explicit debt in concurrency, scaling and durability.

---

*Series «The Frontier of the Kernel»: [index](../introduccion-y-metodo/) · previous: [ABI, syscalls and compatibility — The Frontier of the Kernel — III](../abi-syscalls-y-compatibilidad/) · next: [Security and isolation — The Frontier of the Kernel — V](../seguridad-y-aislamiento/).*
