---
title: "Avvio, pacchettizzazione e ciclo di vita — La frontiera del nucleo — IX"
description: "Revisione della catena di avvio UEFI, formati di immagine, initramfs, pacchettizzazione del kernel, installer, supporti live, ciclo di vita e catena di fornitura."
keywords: ["UEFI", "systemd-boot", "UKI", "initramfs", "Secure Boot", "TPM", "riproducibilità", "pacchettizzazione del kernel", "installer", "ISO live", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 9
categories: ["Tecnologia", "Ricerca", "Sistemi operativi", "Avvio"]
image: "/images/blog/nucleo-frontera-9.webp"
---

# Avvio, pacchettizzazione e ciclo di vita — La frontiera del nucleo — IX

## Riassunto

Questa parte esamina la catena di avvio UEFI, i formati di immagine, A/B e rollback, l'initramfs, la pacchettizzazione e la politica del kernel, gli installer, i supporti live e la catena di fornitura. Confronta Ferrix, Ferrite, Rux, Zinnia, Asterinas, justOS e Scarlet (istantanea 2026-12-18) e usa Kavrion/X (istantanea 2026-12-20) come caso circoscritto.

## 1. Catena di avvio: fasi e responsabilità

Su x86_64 UEFI, ogni fase dell'avvio valida ciò che riceve: firmware e caricatore non appartengono al nucleo di fiducia del kernel.

| Fase | Responsabilità | Contratto |
|---|---|---|
| Firmware UEFI | POST, memoria, PCIe, scelta della voce di avvio | Mappa di memoria, GOP, RSDP |
| Caricatore o stub | Caricare kernel, cmdline e initrd | PE UEFI, Limine, GRUB, systemd-boot, PVH o protocollo Linux |
| Kernel | Architettura, memoria, scheduler, VFS e driver | `BootInfo` versionato con *magic* e versione, cmdline, initrd |
| Initramfs | Risolvere `root=`, montare radice e pseudo-filesystem, eseguire init | `root=`, UUID o etichetta, `argv` |
| Init e userspace | PID 1, target, getty, login, servizi | systemd o un altro init |

Il contratto caricatore-kernel deve essere esplicito e versionato: `BootInfo` con *magic*, versione, range di memoria, initrd e cmdline; il kernel valida range, allineamento e checksum e non esegue dati del caricatore. Linux usa stub EFI, GRUB o systemd-boot. Buone pratiche: initramfs ridotto, kernel e voce precedenti come riserva, verificare l'immagine prima di cambiare il `default`, e Secure Boot, firme e TPM all'interno di una politica di recupero. Provare in OVMF con Secure Boot non equivale a una catena di fiducia di produzione.

## 2. Formati di immagine di avvio, A/B e rollback

La UKI (*Unified Kernel Image*) è un PE con kernel, initramfs, cmdline e metadati in sezioni; `systemd-stub` le espone e systemd-boot può avviarla. Offre aggiornamento atomico, firma PE e misurazione TPM, ma dipende dal protocollo Linux e dagli strumenti di `systemd-stub`. Un'immagine propria con initramfs incorporato disaccoppia il formato e serve quando il kernel non implementa lo stub EFI di Linux; in cambio richiede specifica, strumenti, firma e verifica propri.

L'aggiornamento A/B conserva due slot o una coppia attuale-precedente con versione e checksum. Prima di cambiare il `default` si verifica la candidata; la voce precedente deve continuare ad avviarsi e il rollback viene testato. I casi limite sono interruzione di corrente, ESP piena, versione corrotta e downgrade. La ESP FAT32 senza journaling richiede ordine di scrittura, copie e verifica. justOS usa A/B da 24 MiB con SHA-256 e `BOOT.CTL`; Ferrix, A/B con riserva, verifica e fasi 0–12 verificate su x86_64, AArch64 e ARMv7-A; OchraOS, A/B con EROFS. Il costo è spazio, raccolta degli slot e coordinazione con caricatore e TPM.

## 3. Initramfs minimo e rootfs reale

L'initramfs è un archivio temporaneo che il kernel decomprime in memoria per eseguire un userspace precoce: individua la radice reale, ne prepara l'accesso ed esegue `init`, senza sostituire il sistema installato. Include il driver di archiviazione e i moduli necessari, risolve `root=` per dispositivo, UUID o etichetta, monta livelli di blocco e pseudo-filesystem con permessi corretti (`/run` 0755, `/dev/shm` 1777), copia la risoluzione DNS, costruisce un `argv` terminato da NUL e diagnostica l'assenza della radice.

La separazione initramfs/rootfs riduce superficie e tempo: in Linux lo generano mkinitcpio, dracut o booster e si rigenera con il kernel; nel live include firmware e moduli e cresce molto; i confronti di dimensione devono distinguere i due casi. Kernel e initramfs si firmano, versionano e aggiornano come unità; risolvere `ConditionNeedsUpdate` con `touch /usr` e `systemd-update-done` evita lavoro al primo avvio.

## 4. Pacchettizzazione del kernel, politica e distribuzione delle fonti

Il kernel è un pacchetto critico: fornisce `linux` in sistemi di tipo Arch, entra in conflitto con altri kernel, include immagine, initramfs, header, script e politica. Separare dati e politica dal binario permette di cambiare regole senza ricompilare. Una politica dichiarativa con hook di sincronizzazione, ricarica e indice dei moduli applica guardie consistenti e, in modalità *fail-closed*, rifiuta transazioni su kernel, avvio o moduli se manca o è invalida. Un'ABI dei moduli propria, versionata, firmata e separata da Linux evita di emulare il KABI e caricare `.ko`, in cambio di dichiarare la versione del kernel.

Ferrite usa PKGBUILD di Arch e desktop Wayland con labwc/wlroots; Ferrix combina userland proprio e binari Debian; Rux parte da Ubuntu 22.04/24.04; Zinnia usa bootstrap di tipo Void/xbps con driver ELF dall'initrd; justOS installa Debian su JustFS; Asterinas usa AsterNixOS e Nix; Scarlet compone bundle multi-ABI. Un tarball con `vendor/`, script e SHA-256 documenta l'albero, ma non è una release firmata: questa richiede firma degli artefatti, fonte riproducibile e SBOM.

## 5. Installer: flusso, profili e validazione

L'installer è un orchestratore con stati verificabili: controlla UEFI, strumenti, asset, rete e spazio; configura disco, modalità *wipe* o dualboot, ESP, lingua, tastiera, fuso orario, hostname, credenziali e profilo; partiziona la GPT con ESP FAT32 e radice ext4 o prepara spazio libero; formatta, monta, installa pacchetti in linea o da repository locali, copia kernel, initramfs e strumenti, configura identità, utenti, gruppi e shell, predispone servizi e voci di avvio, valida e smonta.

La validazione successiva controlla mount e UUID, pacchetti richiesti, assenza di kernel non consentiti, eseguibili chiave, layout del kernel e voci di avvio, identità, locale, fstab, utente, gruppi, servizi e rete; se qualcosa fallisce, interrompe senza emettere il marcatore di successo. L'autoinstallazione usa un parametro di cmdline (`kavrion.auto=1` o `xauto=1`) e un disco `cidata` con `x-install.json`, e fallisce in modo rumoroso se manca qualcosa o la rete non risponde. Gli E2E automatici non sostituiscono il test del flusso interattivo completo su una VM reale.

## 6. Supporti live, pacchettizzazione nativa e ciclo di vita

Un supporto live impacchetta caricatore UEFI/BIOS, kernel live, initramfs con firmware e moduli, rootfs compresso —squashfs o erofs— e strumenti. La variante online scarica da mirror ufficiali; quella offline incorpora repository o pacchetti. Il generatore deve coprire profili compatibili con archiso, modalità iso/netboot/bootstrap, Secure Boot, dm-verity, SBOM e riproducibilità. Dominano la dimensione l'initramfs e il rootfs. Un kernel preso in prestito da un'altra piattaforma semplifica il bring-up, ma introduce dipendenza dall'ABI e marchi altrui nel live; il sistema installato deve avviarsi con kernel proprio.

Il ciclo di vita installato include aggiornamenti, hook del kernel, verifica dell'immagine, cambio di voce, riserva, rollback e primo avvio con rete e systemd risolti. La separazione delle versioni dei moduli e la validazione di ABI e `vermagic` evitano caricamenti incompatibili. La durabilità e le interruzioni di corrente si dichiarano e si testano; ext4 senza journal non offre garanzie di journaling.

## 7. Catena di fornitura e riproducibilità

La catena copre compilazione e artefatto: toolchain fissata, dipendenze vendorizzate, firma di repository e pacchetti, chiavi di release fuori dal repository, SBOM e checksum. Un repository locale firmato con chiave di laboratorio è un avanzamento di laboratorio, non di produzione. Secure Boot proprio e TPM fisico completano la catena solo con politica di recupero e misurazione verificabile.

La riproducibilità bit a bit richiede `SOURCE_DATE_EPOCH`, timestamp riproducibili in mksquashfs, serial e volume ID invarianti in FAT, ordine deterministico in tar e cpio, PE e GRUB SBAT deterministici e confronto di due build. SBOM (`pkglist`, `sbom.spdx.json`), somme SHA-256/512 e firme GPG/CMS/PE documentano il risultato. La firma di release, la riproducibilità completa e l'audit delle chiavi sono ancora in sospeso in Kavrion.

## 8. Confronto di avvio, pacchettizzazione e ciclo di vita

| Progetto | Avvio | Pacchettizzazione e userland | Lezione |
|---|---|---|---|
| Ferrix | Fasi 0–12; A/B con riserva | Userland proprio e Debian; radice btrfs | Rollback e test per affermazione |
| Ferrite | Loader UEFI proprio e vDSO | PKGBUILD Arch; labwc/wlroots | Pacchettizzazione standard senza accoppiare il kernel |
| Rux | Kernel multiarchitettura | Ubuntu 22.04/24.04; systemd 255 | Userland standard e LTP |
| Zinnia | Limine; driver ELF dall'initrd | Bootstrap di tipo Void/xbps | Costo dei moduli condivisi |
| justOS | A/B 24 MiB, SHA-256 e `BOOT.CTL` | Debian su JustFS; boot pack RO | Slot A/B e driver separati |
| Asterinas | OSDK, PVH/Firecracker | AsterNixOS; self-host Nix/Cargo | OSDK e ktest riproducibili |
| Scarlet | Bundle; hypervisor SHV | Base, desktop, Debian, Android | Personalità isolate |

Ferrite, Rux, justOS e Zinnia riutilizzano formati noti e concentrano lo sforzo su ABI e politica; Ferrix, Scarlet e Asterinas sviluppano più componenti propri in cambio di manutenzione. Aggiornamento e rollback vanno testati.

## 9. Caso di studio: Kavrion e X

UEFI carica `BOOTX64.EFI` (applicazione EFI PE32+). Lo stub ottiene GOP, mappa di memoria e RSDP, cattura `LoadOptions` UTF-16LE/ASCII come cmdline, chiama `ExitBootServices` e salta al kernel con `BootInfo` validato. Il kernel inizializza architettura, memoria, scheduler, VFS e driver di base. L'initramfs ufficiale, freestanding e senza libc, risolve `root=`, `root=UUID=` o `root=LABEL=` oppure scansiona ext4, monta radice RW e pseudo-filesystem, copia `resolv.conf`, costruisce `argv` con NUL ed esegue `systemd`; systemd 262 come PID 1 arriva a `multi-user.target`, tty1 e ttyS0.

La KBI (*Kavrion Boot Image*) è un'immagine EFI con sezione `.kavrion` che incorpora `initramfs.cpio`; sostituisce la UKI di `systemd-stub` perché Kavrion è un'applicazione EFI e non un kernel Linux. Risiede nella ESP (`/boot/EFI/Linux/...efi`) e systemd-boot la avvia con `root=UUID=...`. `x kernel sync` costruisce e verifica la KBI prima di sostituire il `default`, aggiorna voce e `loader.conf` (`timeout 0`, `default kavrion.conf`), conserva la precedente come riserva e ammette `--stage`; `x kernel list/info/update/rollback` gestiscono le versioni. La ESP è FAT32, anche se il sistema installato non monta `/boot` in fstab; installer e live la manipolano. Rischi: interruzione di corrente, ESP piena, versione corrotta e downgrade.

`kavrion-kernel` fornisce `linux`, entra in conflitto con `linux`, `linux-lts` e `linux-zen`, e include kernel UEFI/KBI, initramfs, script, strumenti e politica. Si costruisce con `xpkg`/`makepkg` e `tools/build-packages.sh`; il repository locale `kavrion.db` è firmato con GPG (`sig_level=required`, chiave di laboratorio) e storicamente raccoglie 11 `.xp` (6 base e 5 desktop). `kavrion-kernel-policy` è un TOML che xpm valida: il profilo `kavrion` evita i repo Arch, richiede `kernel_provider = kavrion-kernel`, moduli firmati e avviso DKMS, nega `linux-headers` e lascia firmware/api-headers come opzionali; `arch-compat` abilita i repository Arch, mantiene il provider e blocca i kernel Linux. Le regole bloccano i kernel Arch salvo `--force`, proteggono `kavrion-kernel*` e richiedono il provider; gli hook sincronizzano il kernel, ricaricano la politica e aggiornano l'indice dei moduli. È *fail-closed*: senza politica valida, xpm rifiuta transazioni su kernel, avvio o moduli. `xpm`, `xpkg` e `xpm-aur` usano workspace proprio e `scripts/repo-cargo.sh`; `mkxiso` genera ISO e `xtask dist` produce fonti con `SHA256SUMS`, senza essere una release firmata.

`xinstall` parte su tty1 con autologin root o da shell; la modalità automatica richiede `kavrion.auto=1` o `xauto=1` e un disco `cidata` con `x-install.json`. Il configuratore sceglie disco, wipe/dualboot, ESP, lingua, tastiera, timezone, hostname, credenziali, profilo `full` o `core`, desktop (`none`, Sway, Hyprland, Niri, KDE, GNOME), virtualizzazione, NetworkManager e `extra_packages` (regex), e controlla lo spazio: 10 GiB base + 5 `full` + 15 desktop + 6 virtualizzazione, regolando `MIN_SIZE` in dualboot; 45 GiB superano `full`+Hyprland (30 di radice e 2 di ESP). `install.sh` valida JSON, UEFI, strumenti, asset e spazio; partiziona la GPT (ESP FAT32, radice ext4) o dualboot; installa con xpm in linea o da repo di laboratorio; copia kernel, initramfs, script e utilità; configura identità, utenti e gruppi; predispone servizi e voci di avvio; pulisce le cache; valida con `validate.sh` e solo allora stampa `KAVRION_INSTALL_DONE`. `validate.sh` copre mount/UUID, pacchetti, assenza di kernel Linux, eseguibili, layout KBI/systemd-boot, identità, locale, fstab, utente, gruppi, servizi e rete.

Gli E2E documentati mostrano portata e lacune. L'offline storico ha installato core con ~210 pacchetti (36 obbligatori) in ~46–58 s e si è avviato in ~28 s; la ISO online del 2026-12-20 ha chiuso core con 41 pacchetti e core+`cowsay` con 42; `full`+Hyprland è stato validato in una build precedente con 111 pacchetti e 117 check e non è stato ripetuto su quella ISO. Il flusso interattivo è ancora in sospeso su VM reale.

La ISO online si costruisce con `scripts/build-iso-online.sh`: compila strumenti, kernel UEFI e initramfs ed esegue `mkxiso --allow-rootless` con il profilo `mkxiso/profile`; l'output va in `out/kavrion-online/`. Non incorpora `.xp` né repo locale: installa Arch/AUR in linea e copia kernel, script e strumenti del supporto. Il kernel live è Linux di Arch (`linux` + `mkinitcpio-archiso`) perché Kavrion non monta squashfs/ISO9660; il sistema installato avvia Kavrion. Un hook di branding scrive `os-release`, `issue` e `motd`; l'istantanea mostra ancora “X Linux” e `ID=xlinux`, e la politica richiede di togliere “Linux” dalle stringhe visibili. Avvio GRUB UEFI + SYSLINUX BIOS, voci “install medium” e “autoinstall” (`kavrion.auto=1 xauto=1`); ISO ~1,2 GiB. Rischi: interazione reale di xinstall, marchio senza “Linux”, installer online robusto, chiavi/Secure Boot/TPM/riproducibilità, kernel live preso in prestito, durabilità ext4 senza journal/LUKS/btrfs e hardware reale.

## Conclusioni

La catena di avvio richiede contratti espliciti tra firmware, caricatore, kernel, initramfs e init e rollback testato. La UKI integra l'ecosistema Linux; un'immagine propria disaccoppia il formato in cambio di specifica, firma e strumenti. La pacchettizzazione del kernel è politica di sistema: provider, hook, ABI dei moduli e regole *fail-closed* determinano cosa si aggiorna e come si recupera. I progetti confrontati mostrano combinazioni praticabili con costi diversi. Kavrion e X coprono la catena con KBI, systemd-boot, xpm, politica dichiarativa, xinstall, ISO online e validazione; restano in sospeso l'installer interattivo, il marchio altrui del kernel live, la firma di produzione e la riproducibilità.

---

*Serie «La frontiera del nucleo»: [indice](../introduccion-y-metodo/) · precedente: [Grafica e sessione Wayland — La frontiera del nucleo — VIII](../graficos-y-wayland/) · successivo: [Dimensioni, prestazioni e validazione — La frontiera del nucleo — X](../tamanos-rendimiento-y-validacion/).*
