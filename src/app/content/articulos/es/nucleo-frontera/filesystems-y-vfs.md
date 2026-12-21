---
title: "Sistemas de archivos y VFS — La frontera del núcleo — VI"
description: "Estudio del VFS, la resolución de rutas, los montajes clásicos y modernos, ext4, tmpfs, overlay, page cache, permisos, consistencia ante cortes y notificaciones, con comparación entre kernels y el caso Kavrion."
keywords: ["VFS", "resolución de rutas", "montajes", "openat2", "ext4", "journaling", "tmpfs", "overlayfs", "page cache", "xattrs", "inotify", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 6
categories: ["Tecnología", "Investigación", "Sistemas operativos", "Filesystems"]
image: "/images/blog/nucleo-frontera-6.webp"
---

# Sistemas de archivos y VFS — La frontera del núcleo — VI

## Resumen

Esta parte estudia el VFS y sus objetos, la resolución de rutas y sus controles de escape, la API de montaje clásica y la nueva API por descriptores, los namespaces de montaje y la propagación. Revisa las familias de sistemas de archivos (ext4, tmpfs, devfs/devpts, procfs, sysfs, cgroup2, overlay, 9p, vfat), la consistencia y el journaling ante cortes, la page cache y el writeback, permisos, xattrs, notificaciones y observabilidad. Se comparan Ferrix, Ferrite, Rux, Zinnia, Asterinas y otros kernels (instantánea 2026-12-18), con un caso de estudio acotado sobre Kavrion (corte 2026-12-20).

## 1. Objetos del VFS y contrato de operaciones

El VFS separa nombres de almacenamiento y coordina resolución de rutas, permisos, montajes apilados y `bind`, page cache, `mmap`, locks (`flock`, POSIX/OFD), `fsync`/`sync`, `statfs` y notificaciones. Concentra detalles de ABI (`statx`, flags `O_*`, `errno`, tipos de dentry, `renameat2`, xattrs), así que un fallo del VFS se observa como incompatibilidad de userspace.

| Objeto | Responsabilidad |
|---|---|
| Superbloque / montaje | filesystem montado, opciones, identidad y ciclo de vida |
| Inodo | metadatos, tipo, permisos, tamaño y operaciones |
| Dentry | entrada de directorio y caché de resolución de nombres |
| File | instancia abierta: inodo, offset, flags y modo de acceso |
| Mount | relación entre punto de montaje, raíz del FS y tabla de montajes |
| Path | resultado de resolución con protección contra escapes |

Linux y los kernels POSIX usan inodo, dentry, file y superbloque con tablas de descriptores; los modelos de handles con derechos (Ferrix con nueve objetos, Scarlet) reutilizan objetos comunes entre ABI. Ferrix y vibeOS unifican memoria anónima, page cache, shm y DMA en un `Vmo`; Rux usa path walk casi sin locks y dentries negativas; Zinnia organiza el VFS de forma modular.

## 2. Resolución de rutas y seguridad del path walk

La resolución recorre el path componente a componente, aplica `.` y `..`, expande symlinks con contador de saltos y cruza puntos de montaje. Los límites de longitud (4 KiB en la configuración actual de Kavrion, como `PATH_MAX` en Linux) y profundidad acotan coste y recursión. `O_NOFOLLOW` rechaza un symlink final, `O_PATH` obtiene un descriptor para operaciones de ruta sin abrir el archivo y `openat2` admite `RESOLVE_*` (`BENEATH`, `IN_ROOT`, `NO_SYMLINKS`, `NO_MAGICLINKS`, `NO_XDEV`, `CACHED` en Linux) para confinar la resolución o prohibir saltos. Se verifican escapes de `chroot` o namespace, y los symlinks mágicos (`/proc/<pid>/ns/*`, `/proc/self/fd/*`) exigen cuidado con `O_NOFOLLOW` y `readlink`.

La caché de nombres combina rendimiento y corrección. Rux usa path walk casi sin locks con reclamaciones tipadas (`WalkClaim`) en bancos de lectores por CPU, publicación de otro banco por escritores y liberación diferida; las dentries negativas se memorizan contra la generación del padre. Kavrion mantiene un `dir_cache` por montaje (LRU de 16.384 entradas, `Hit`/`Absent`) invalidado en `create`, `mkdir`, `unlink`, `rmdir`, `symlink`, `hard_link` y `rename`, y un `inode_cache` con `Weak<InodeSlot>`. Cada mutación debe invalidar las entradas afectadas; un fallo produce errores intermitentes. Ferrite usa dcache y callbacks de `epoll`; Zinnia halló fricciones con `dyn Trait`/vtables y mutabilidad interior.

## 3. Montajes, nueva API y namespaces

La API clásica se basa en `mount(2)` y `umount2`: `bind` y `bind` recursivo, `remount`, `move`, *overmount* y *detach* con `MNT_DETACH`; `pivot_root` y `chroot` cambian la raíz. La nueva API sustituye nombres por descriptores: `fsopen` abre el contexto del filesystem, `fsconfig` fija opciones, `fsmount` crea un montaje desacoplado, `move_mount` lo une al árbol, y `open_tree`, `fspick` y `mount_setattr` clonan, seleccionan y cambian atributos sin carreras con el nombre. systemd y los contenedores exigen al menos `tmpfs`, `sysfs`, `proc`, `ext4`, `overlay` y `cgroup2`, y `/proc/self/mountinfo` con IDs coherentes con `statx`, opciones y propagación. Los pseudo-filesystems no deben forzarse en solo lectura si systemd necesita escribir; `statx` debe reportar `STATX_ATTR_MOUNT_ROOT` y `st_dev`/`st_rdev` coherentes.

Los namespaces de montaje (`unshare(CLONE_NEWNS)`, `setns`) aíslan el árbol por proceso y son visibles en `/proc/<pid>/ns/mnt`; la propagación `shared`, `slave`, `private` y `unbindable` es madurez avanzada y, si falta, se devuelve error honesto. Ferrix diseñó los namespaces desde el inicio; Asterinas implementa propagación, nueva API, overlayfs y virtio-fs con xfstests. Kavrion cubre montaje clásico y `fsopen`/`fsconfig`/`fsmount`/`move_mount`, con `open_tree`/`fspick`/`mount_setattr` según el código, namespaces mnt/UTS reales y el resto con `EINVAL`/`ENOSYS`; `open_tree_attr` (467) es benigno no implementado y la propagación sigue pendiente.

## 4. Familias de sistemas de archivos

| FS | Función | Notas y comparación |
|---|---|---|
| ext4 | disco, journal opcional | extent trees, xattrs/ACL, `fsync`; Ferrite y Rux con JBD2; Rux con htree y checksums |
| tmpfs | archivos en memoria | shm, `/tmp`, `/run`; coherente con `mmap` y writeback |
| devfs / devpts | nodos y PTYs | `/dev` y PTYs UNIX98; udev depende de sysfs y `uevent` |
| procfs / sysfs | interfaz kernel-userspace | `/proc/<pid>`, `mountinfo`, `ns`; buses, clases y `uevent` |
| cgroup2 | control y contabilidad | archivos de control, eventos, contabilidad CPU |
| overlay | RO + capa superior RW | `copy-up`, whiteouts, xattrs, coherencia de page cache |
| 9p | compartición por virtio | laboratorio y anfitrión, RO/RW |
| vfat | FAT32 para la ESP | actualizaciones de arranque |
| btrfs / LUKS | COW y cifrado | Ferrix btrfs RW en ring 3; LUKS fuera del MVP |

Los pseudo-filesystems son superficie de ABI: udev, logind, NetworkManager y systemd leen y escriben sysfs, procfs y cgroup2, y sus atributos y permisos importan como los de un FS de disco. Overlay arranca un live sin modificar el medio (base RO sobre tmpfs/erofs/squashfs y capa superior escribible), pero la persistencia real exige dispositivo escribible y recuperación probada; sus pruebas son creación, modificación y borrado en la capa superior, renombrado entre capas, hardlinks, permisos, xattrs, montajes anidados y xfstests. vfat cubre la ESP y las actualizaciones de KBI.

Ferrix demuestra btrfs RW desde un driver de disco en ring 3 con replay del log tree y `btrfs check` tras cientos de cortes de QEMU; Ferrite cubre ext4 con JBD2, FAT32 y tmpfs/procfs/sysfs; Rux, ext4 con htree, checksums y jbd2; Asterinas, overlayfs y virtio-fs con xfstests; DragonOS incluye FUSE.

## 5. Consistencia, journaling y ext4-ro

El journaling registra las transacciones de metadatos en un log antes de aplicarlas, de modo que tras un corte el replay recupera las confirmadas y descarta las incompletas; JBD2 es el mecanismo de ext4. Sin journal, las escrituras de metadatos no son atómicas y un power-cut puede dejar el FS inconsistente: es una decisión de alcance, no una propiedad de producción. La durabilidad se demuestra experimentalmente: matar QEMU en momentos aleatorios durante escrituras y comprobar `e2fsck` y el montaje, verificar `fsync` de archivos y directorios, comprobar atomicidad y visibilidad de `rename` tras el corte y, si hay journal, probar el replay. Herramientas externas (`e2fsck`, `btrfs check`, `xfs_io`) sirven de oráculo independiente.

Ferrite implementa ext4 con replay JBD2; Rux usa ext4 con extent trees, htree, checksums y jbd2 y lo somete a xfstests; Ferrix usa btrfs con replay del log tree y verificación con `btrfs check` tras cientos de cortes de QEMU; Asterinas emplea xfstests para overlayfs y virtio-fs. Kavrion separa `libs/ext4-ro`, un parser puro host-testeable (`readdir_inode(ino)`, lectura/escritura acotada, sin dependencias de kernel), que no sustituye las pruebas del ext4 RW; su ext4 sin journal se detalla en el caso de estudio.

## 6. Page cache, mmap y writeback

La page cache indexa páginas de 4 KiB por `(inodo, offset)` y sirve a `read`, `write`, `mmap`, `tmpfs` y memoria compartida. Una escritura en `tmpfs` o en un archivo mapeado debe ser visible a `read` y a otros mapeos, y `msync`/`munmap` deben respetar el contrato. Los buffers DMA o mapeos de dispositivo fijan páginas no reclamables; bajo presión, las limpias se descartan y las sucias se escriben o retienen. Los watermarks de escritura sucia y el writeback evitan agotar memoria, y las cachés de metadatos (dentries e inodos) dominan el arranque en sistemas con miles de archivos: su invalidación importa tanto como su tasa de acierto.

Ferrix y vibeOS unifican memoria anónima, page cache, shm y DMA en un `Vmo`: un driver de bloque llena el mismo objeto que sirve la page cache, sin copias. Rux mantiene page cache global con LRU, reverse mappings, `kswapd`, swap en PTE, huge pages, OOM y memory cgroup. En Kavrion la page cache global usa LRU `BTreeSet<(last_used, Key)>` (`O(log n)`), 4096 páginas (16 MiB) y bypass de lecturas ≥128 KiB; `tmpfs` soporta `MAP_SHARED|PROT_WRITE` con pins, PTEs compartidas y writeback en `munmap`, salida o `msync`.

## 7. Permisos, xattrs, locks y notificaciones

Los permisos se comprueban en el punto de uso y no solo al abrir: lectura, escritura y ejecución, propietario/grupo/otros, capacidades, `setuid`/`setgid`, *sticky bit* y flags de montaje (`ro`, `nosuid`, `nodev`, `noexec`, `nosymfollow`). Los xattrs (`getxattr`/`setxattr`/`listxattr`/`removexattr`) transportan `security.capability` para file capabilities y ACL POSIX; udev y logind dependen de que ACL y xattrs estén completos en los puntos que usan. Los locks (`flock`, POSIX/OFD) necesitan una clave estable de inodo para archivos no regulares (`/dev/console`, FIFOs, chardevs), y un FIFO abierto `O_RDWR` (`PipeDual`) es necesario para `dm-event`.

Las notificaciones se apoyan en `inotify` real, con clave `(fs_id, ino)` y semántica de `CLOSE_WRITE`, `MOVED_FROM`/`MOVED_TO`, `DELETE_SELF` e `IGNORED`, usada por editores, gestores de archivos y alternativas a udev. `cgroup2` sintetiza `IN_MODIFY` en cambios de `procs`, `threads` y `freeze`, y `DELETE_SELF`/`IGNORED` en `rmdir`; `fanotify` queda fuera del MVP. La integración con `poll`/`epoll` debe despertar cuando llega un evento, se cierra el extremo o cambia el recurso.

## 8. Observabilidad, pruebas y huecos

La observabilidad empieza en los logs del kernel en serie (`kernel: enosys`, `panic`, `oops`, `I/O error`, `corrupt`, `failed`) y sigue en el invitado con `mount`, `findmnt`, `df`, `stat`, `lsattr`, `getfattr`, `fsck.ext4` (solo offline), `dmesg` y `journalctl -k`. Los tests de host cubren parsers, extents, checksums y estructuras on-disk (`cargo test -p kernel-fs --offline`, `cargo test -p ext4-ro --offline`); los smokes cubren `fsmeta`, `9p`, `nvme`, `virtio`, particiones, persistencia, overlay, `filemap` y PTY. El siguiente nivel es trazabilidad (tracefs, kallsyms, kprobes, sysrq, wchan, detectores de lockup) y fuzzing on-disk.

Los huecos típicos son suites diferenciales (`xfstests`, LTP de FS), pruebas de power-cut y corrupción controlada, propagación y API nueva completas, ACL/xattrs completos, vfat en runtime y políticas finas de reclaim, swap y contabilidad.

## 9. Caso de estudio: Kavrion y X

| FS | Estado | Notas |
|---|---|---|
| ext4 | RW, sin journal | extent trees, symlinks, xattrs/ACL/`security.capability`, `fsync`/`statfs`, `mknod`; persistencia verificada en QEMU |
| tmpfs | RW | `MAP_SHARED` escribible con pins y PTEs compartidas, writeback en `munmap`/salida/`msync`, sin techo fijo de 64 MiB |
| devfs / devpts | RW | nodos bloque/carácter, symlinks, `/dev/tty0`, `/dev/null`, `/dev/zero`, `/dev/random`; PTYs UNIX98 |
| procfs / sysfs | dinámicos | `/proc/<pid>`, `self`, `fdinfo`, `maps`, `mountinfo`, `ns`, `sys/kernel`; buses/clases, `uevent` y hooks cgroup2 |
| cgroup2 | parcial/maduro | archivos de control, `cgroup.events` sintético, contabilidad CPU; stats y controladores en evolución |
| overlay | disponible | persistencia y live; faltan pruebas de copy-up, whiteouts y xattrs |
| 9p (virtio) | RO/RW | cliente sobre virtio; laboratorio y anfitrión |
| vfat | driver para ESP | sin montaje en runtime en el kernel histórico |
| btrfs / LUKS | fuera del MVP | no prometerlos sin diseño y pruebas de crash |

El ext4 de Kavrion es la raíz del MVP y funciona sin journal; conserva uid/gid/mode/times/nlink, xattrs/ACL/`security.capability`, `mknod`, `fsync`/`sync` y `statfs`, con persistencia verificada en QEMU. Usa `dir_cache` LRU de 16.384 entradas (`Hit`/`Absent`) invalidado en `create`, `mkdir`, `unlink`, `rmdir`, `symlink`, `hard_link` y `rename`, `inode_cache` con `Weak<InodeSlot>`, `MountContext` en `inode.rs`, read-ahead de 8 bloques (32 KiB) y block cache de 2 MiB. Sus mediciones locales bajaron `stat /usr/bin/ls` de 1,004 a 0,068 ms y `scandir+stat /usr/bin` de 1.365,6 a 186,7 ms. El overlay se usa para persistencia y live (base de solo lectura y superior escribible), con copy-up, whiteouts, xattrs y coherencia de page cache como áreas a probar; sobre tmpfs/erofs/squashfs arranca sin modificar el medio, pero la persistencia real necesita dispositivo escribible y recuperación probada.

Huecos declarados: (1) ext4 con journal JBD2 o política de recuperación; (2) xfstests/LTP de FS locales para VFS, ext4, overlay, tmpfs y xattrs; (3) pruebas de power-cut y corrupción controlada; (4) propagación de montajes y API nueva completa (`open_tree`, `move_mount`, `mount_setattr`); (5) ACL/xattr completos para udev/logind/journald; (6) FAT32/vfat en runtime para `x kernel list` y actualizaciones de KBI; (7) reclaim fino, swap y contabilidad de memoria.

## Conclusiones

El VFS y los filesystems concentran buena parte de la compatibilidad observable: rutas sin escapes, montajes con semántica precisa, coherencia entre page cache, `mmap` y writeback, permisos en el punto de uso y notificaciones reales. La durabilidad se demuestra con journaling y pruebas de power-cut, no con la presencia de un filesystem en la tabla de soportes; Ferrix, Ferrite, Rux y Asterinas ilustran niveles distintos de esa evidencia. En Kavrion, ext4 sin journal, overlay sin pruebas de copy-up, API de montaje incompleta y huecos de xattrs y reclaim delimitan un MVP funcional que aún no promete durabilidad de producción.

---

*Serie «La frontera del núcleo»: [índice](../introduccion-y-metodo/) · anterior: [Seguridad y aislamiento — La frontera del núcleo — V](../seguridad-y-aislamiento/) · siguiente: [Redes, drivers y hardware — La frontera del núcleo — VII](../red-drivers-y-hardware/).*
