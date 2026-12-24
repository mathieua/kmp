#!/usr/bin/env bash
# Hides the boot logs and shows the KMP logo until the app starts.
#
# On a clock (setup-pi.sh does this too). Safe to re-run; reboot afterwards:
#   cd ~/alarm-clock && sudo bash scripts/install-quiet-boot.sh
#
# On the Mac, for a freshly flashed SD card, so that even the very first boot
# is quiet (no logo yet: Plymouth isn't installed until setup runs):
#   bash scripts/install-quiet-boot.sh --card /Volumes/bootfs
#
# Options:
#   --portrait-logo left|right   Which way to turn the logo on a panel that is
#                                portrait during boot. Match the xrandr
#                                rotation of the X session (default: left).
#
# The logs are still recorded: journalctl -b
# To see them on screen again, restore the kernel command line and reboot:
#   cd /boot/firmware && sudo cp cmdline.txt.before-quiet-boot cmdline.txt
# config.txt also has a backup, for emergencies only: other scripts edit that
# file later (audio, for one), and restoring it would undo those changes too.
set -euo pipefail

CARD=""
PORTRAIT=left
while [ $# -gt 0 ]; do
    case "$1" in
        --card) CARD="${2:?--card needs the boot partition path}"; shift 2 ;;
        --portrait-logo) PORTRAIT="${2:?--portrait-logo needs left or right}"; shift 2 ;;
        *) echo "Unknown option: $1" >&2; exit 1 ;;
    esac
done
case "$PORTRAIT" in left|right) ;; *) echo "--portrait-logo must be left or right" >&2; exit 1 ;; esac

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# --- Boot files. Only plain bash here: this part also runs on macOS. ---

# Prints the kernel command line with the quiet options merged in. Everything
# already there is kept (Raspberry Pi Imager adds its own settings), except the
# on-screen console, which moves to a virtual terminal nobody looks at.
quiet_cmdline() {
    local word out="" has_console=0
    local -a words
    read -r -a words <<< "$1"
    for word in "${words[@]}"; do
        case "$word" in
            console=tty1|console=tty3)
                [ "$has_console" = 1 ] && continue
                has_console=1; word=console=tty3 ;;
            # Ours, or an older value of ours: re-added below.
            quiet|splash|loglevel=*|logo.nologo|systemd.show_status=*) continue ;;
            vt.global_cursor_default=*|plymouth.ignore-serial-consoles) continue ;;
        esac
        out="$out${out:+ }$word"
    done
    [ "$has_console" = 1 ] || out="$out console=tty3"
    # plymouth.ignore-serial-consoles: Plymouth shows no logo when a serial
    # console is configured, which is the default on Raspberry Pi OS.
    echo "$out quiet splash loglevel=3 logo.nologo systemd.show_status=false" \
         "vt.global_cursor_default=0 plymouth.ignore-serial-consoles"
}

# Replaces $1 with stdin through a temporary file, so a power cut can't leave
# half a boot file. Keeps the first original as a backup.
replace_boot_file() {
    cat > "$1.new"
    [ -s "$1.new" ] || { echo "Refusing to write an empty $1" >&2; rm -f "$1.new"; exit 1; }
    if cmp -s "$1" "$1.new"; then
        rm "$1.new"; echo "  $1 already up to date"; return
    fi
    [ -e "$1.before-quiet-boot" ] || cp "$1" "$1.before-quiet-boot"
    sync
    mv -f "$1.new" "$1"
    sync
    echo "  Updated $1"
}

quiet_boot_files() {
    local dir="$1" line
    # The kernel command line is a single line; ignore stray blank ones.
    line="$(tr -d '\r' < "$dir/cmdline.txt" | grep -v '^[[:space:]]*$' || true)"
    case "$line" in
        *$'\n'*) echo "$dir/cmdline.txt has several lines; fix it first" >&2; exit 1 ;;
        *root=*) ;;
        *) echo "$dir/cmdline.txt has no root= setting; not touching it" >&2; exit 1 ;;
    esac
    quiet_cmdline "$line" | replace_boot_file "$dir/cmdline.txt"

    # No rainbow square. The [all] makes it apply whatever section the file
    # ends in.
    if ! grep -q '^disable_splash=1' "$dir/config.txt"; then
        { cat "$dir/config.txt"; printf '\n[all]\ndisable_splash=1\n'; } | replace_boot_file "$dir/config.txt"
    else
        echo "  $dir/config.txt already up to date"
    fi
}

if [ -n "$CARD" ]; then
    [ -f "$CARD/cmdline.txt" ] && [ -f "$CARD/config.txt" ] ||
        { echo "$CARD is not a Raspberry Pi boot partition" >&2; exit 1; }
    echo "→ Hiding boot logs on the SD card"
    quiet_boot_files "$CARD"
    echo "Done. Eject the card before removing it."
    exit 0
fi

# --- From here on: on the clock itself ---
[ "$EUID" -eq 0 ] || { echo "run as root" >&2; exit 1; }
APP_USER=pi
APP_HOME="$(getent passwd "$APP_USER" | cut -d: -f6)"

if [ -f /boot/firmware/cmdline.txt ]; then
    BOOT_DIR=/boot/firmware
elif [ -f /boot/cmdline.txt ]; then
    BOOT_DIR=/boot
else
    echo "Could not find cmdline.txt" >&2
    exit 1
fi

echo "→ Installing the boot splash"
# fontconfig: Plymouth's initramfs hook fails without fc-cache.
apt-get install -y --no-install-recommends plymouth fontconfig
THEME=/usr/share/plymouth/themes/kmp
mkdir -p "$THEME"
install -m 644 "$SRC"/splash/kmp.plymouth "$SRC"/splash/kmp.script "$SRC"/splash/logo.png "$THEME/"
install -m 644 "$SRC/splash/logo-$PORTRAIT.png" "$THEME/logo-portrait.png"
plymouth-set-default-theme kmp

# Plymouth normally quits as soon as logins are allowed, but the app then
# still waits for wifi-check (30 s or more without WiFi). Keep the logo up
# until that is done, and leave it on screen while X starts.
echo "→ Keeping the splash up until the app starts"
mkdir -p /etc/systemd/system/plymouth-quit.service.d /etc/systemd/system/kmp-backend.service.d
cat > /etc/systemd/system/plymouth-quit.service.d/kmp.conf << 'EOF'
[Unit]
After=wifi-check.service

[Service]
ExecStart=
ExecStart=-/usr/bin/plymouth quit --retain-splash
EOF
# X can't take the display while Plymouth holds it. (getty@ has this already.)
cat > /etc/systemd/system/kmp-backend.service.d/quiet-boot.conf << 'EOF'
[Unit]
After=plymouth-quit-wait.service
EOF

# Without the OTA layout the app starts from the tty1 auto-login, which prints
# a prompt, the message of the day and X's own log. Silence those three.
echo "→ Silencing the tty1 login"
AUTOLOGIN=/etc/systemd/system/getty@tty1.service.d/autologin.conf
if [ -f "$AUTOLOGIN" ]; then
    cat > "$(dirname "$AUTOLOGIN")/quiet-boot.conf" << EOF
[Service]
ExecStart=
ExecStart=-/sbin/agetty --autologin $APP_USER --skip-login --nonewline --noissue --noclear %I \$TERM
EOF
fi
install -o "$APP_USER" -g "$APP_USER" -m 644 /dev/null "$APP_HOME/.hushlogin"
if [ -f "$APP_HOME/.bashrc" ]; then
    sed -i 's|^\( *\)startx$|\1startx > ~/.startx.log 2>\&1|' "$APP_HOME/.bashrc"
fi
systemctl daemon-reload

echo "→ Rebuilding the initramfs (takes a minute)"
update-initramfs -u

# Last, so that a failure above leaves the boot messages visible.
echo "→ Hiding boot logs"
quiet_boot_files "$BOOT_DIR"

echo
echo "Quiet boot installed. Reboot to see it:  sudo reboot"
