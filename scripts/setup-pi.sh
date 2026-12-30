#!/bin/bash
# Kids Alarm Clock - Raspberry Pi Setup Script
# Run this on a fresh Raspberry Pi OS Lite (64-bit) installation

set -e

echo "=========================================="
echo "Kids Alarm Clock - Pi Setup"
echo "=========================================="

# Check if running as root for certain commands
if [ "$EUID" -eq 0 ]; then
    echo "Please run without sudo. Script will request sudo when needed."
    exit 1
fi

# Fresh Raspberry Pi OS images no longer give the pi user passwordless sudo,
# and this script runs for ~10 minutes (usually under nohup, with no tty to
# prompt on). Cache credentials up front and keep them alive, or bail out
# with instructions rather than failing halfway through.
if ! sudo -n true 2>/dev/null; then
    if [ -t 0 ]; then
        sudo -v
        while true; do sudo -n true; sleep 50; kill -0 "$$" 2>/dev/null || exit; done 2>/dev/null &
    else
        echo "sudo needs a password and there is no terminal to ask on."
        echo "Either run this script interactively (ssh -t ...), or temporarily allow"
        echo "passwordless sudo for the bring-up and remove it afterwards:"
        echo "  echo 'pi ALL=(ALL) NOPASSWD: ALL' | sudo tee /etc/sudoers.d/099_bringup-temp"
        echo "  ...run setup...  then: sudo rm /etc/sudoers.d/099_bringup-temp"
        exit 1
    fi
fi

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

print_step() {
    echo -e "\n${GREEN}>>> $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}Warning: $1${NC}"
}

print_error() {
    echo -e "${RED}Error: $1${NC}"
}

# Step 1: System update
print_step "Updating system packages..."
sudo apt update && sudo apt upgrade -y

# Step 2: Install X11 and display dependencies
print_step "Installing X11 minimal desktop..."
sudo apt install -y \
    xserver-xorg \
    xinit \
    x11-xserver-utils \
    xdotool \
    unclutter \
    --no-install-recommends

# Step 3: Install Chromium (needed for Electron)
print_step "Installing Chromium and dependencies..."
sudo apt install -y \
    chromium \
    libgtk-3-0 \
    libnotify4 \
    libnss3 \
    libxss1 \
    libxtst6 \
    libatspi2.0-0 \
    libdrm2 \
    libgbm1 \
    libasound2

# Step 4: Install development tools
print_step "Installing development tools..."
sudo apt install -y \
    git \
    build-essential \
    python3-pip \
    ffmpeg

# Step 5: Install I2C tools and hardware driver dependencies
print_step "Installing I2C tools and hardware dependencies..."
# util-linux-extra provides hwclock, which Debian 13 (trixie) no longer ships by default
sudo apt install -y i2c-tools python3-smbus python3-lgpio util-linux-extra
sudo pip3 install smbus2 adafruit-circuitpython-bh1750 --break-system-packages

# Step 6: Install Node.js 20 LTS
print_step "Installing Node.js 20 LTS..."
if command -v node &> /dev/null; then
    NODE_VERSION=$(node --version)
    echo "Node.js already installed: $NODE_VERSION"
    if [[ ! "$NODE_VERSION" =~ ^v20 ]]; then
        print_warning "Node.js version is not 20.x, reinstalling..."
        curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
        sudo apt install -y nodejs
    fi
else
    curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
    sudo apt install -y nodejs
fi

# Verify Node installation
echo "Node.js version: $(node --version)"
echo "npm version: $(npm --version)"

# Step 7: Install yt-dlp (for YouTube import feature)
print_step "Installing yt-dlp..."
# default + deno: YouTube needs yt-dlp's solver scripts and a JavaScript runtime.
# yt-dlp only accepts Node 22 or later, so it gets Deno and our Node 20 stays.
sudo pip3 install -U 'yt-dlp[default,deno]' --break-system-packages || sudo pip3 install -U 'yt-dlp[default,deno]'

# Step 8: Configure raspi-config settings
print_step "Configuring Raspberry Pi settings..."

# Enable I2C
if ! grep -q "^dtparam=i2c_arm=on" /boot/firmware/config.txt 2>/dev/null && \
   ! grep -q "^dtparam=i2c_arm=on" /boot/config.txt 2>/dev/null; then
    echo "Enabling I2C..."
    sudo raspi-config nonint do_i2c 0
fi

# Set GPU memory to 128MB (write directly to config.txt)
# Determine config file location first
if [ -f /boot/firmware/config.txt ]; then
    BOOT_CONFIG="/boot/firmware/config.txt"
elif [ -f /boot/config.txt ]; then
    BOOT_CONFIG="/boot/config.txt"
else
    BOOT_CONFIG="/boot/firmware/config.txt"
fi

if ! grep -q "^gpu_mem=" "$BOOT_CONFIG" 2>/dev/null; then
    echo "Setting GPU memory to 128MB..."
    echo "gpu_mem=128" | sudo tee -a "$BOOT_CONFIG"
fi

# DS3231 RTC on the I2C bus (0x68)
if ! grep -q "^dtoverlay=i2c-rtc,ds3231" "$BOOT_CONFIG"; then
    echo "Enabling DS3231 RTC overlay..."
    echo "dtoverlay=i2c-rtc,ds3231" | sudo tee -a "$BOOT_CONFIG"
fi

# Step 9: Configure display (official 7" v1 / Waveshare 5" DSI)
print_step "Configuring display settings..."

# Determine config file location (varies by Pi OS version)
if [ -f /boot/firmware/config.txt ]; then
    CONFIG_FILE="/boot/firmware/config.txt"
elif [ -f /boot/config.txt ]; then
    CONFIG_FILE="/boot/config.txt"
else
    print_error "Could not find config.txt"
    exit 1
fi

# Add touchscreen rotation if not present (landscape mode)
if ! grep -q "lcd_rotate" "$CONFIG_FILE"; then
    echo "Configuring touchscreen for landscape mode..."
    echo "" | sudo tee -a "$CONFIG_FILE"
    echo "# DSI touchscreen (official 7\" v1 / Waveshare 5\") - landscape orientation" | sudo tee -a "$CONFIG_FILE"
    echo "lcd_rotate=2" | sudo tee -a "$CONFIG_FILE"
fi

# Step 10: Create app directory structure
print_step "Creating application directories..."
mkdir -p ~/alarm-clock/{media/{lullabies,music,audiobooks},data/artwork}

# Step 11: Configure auto-login to console
print_step "Configuring auto-login..."
sudo raspi-config nonint do_boot_behaviour B2

# Step 12: Create X11 startup script
print_step "Creating X11 startup configuration..."

cat > ~/.xinitrc << 'EOF'
#!/bin/bash
# Disable screen blanking and power management
xset s off
xset -dpms
xset s noblank

# Hide cursor after 3 seconds of inactivity
unclutter -idle 3 -root &

# Start the alarm clock app
cd ~/alarm-clock
NODE_ENV=production npm start
EOF
chmod +x ~/.xinitrc

# Step 13: Add startx to .bashrc for auto-start
if ! grep -q "startx" ~/.bashrc; then
    print_step "Configuring auto-start on login..."
    cat >> ~/.bashrc << 'EOF'

# Auto-start X11 on login (only on tty1)
if [ -z "$DISPLAY" ] && [ "$(tty)" = "/dev/tty1" ]; then
    startx > ~/.startx.log 2>&1
fi
EOF
fi

# Step 14: Audio
# Audio goes through the I2S amp, configured by hw/install-amp.sh. Remove the
# ~/.asoundrc earlier versions of this script wrote for the old USB speaker —
# it pins ALSA to card 1, which is no longer the speaker.
if grep -q "defaults.pcm.card" ~/.asoundrc 2>/dev/null; then
    rm ~/.asoundrc
    echo "Removed stale USB-speaker ~/.asoundrc"
fi

# Step 15: Install WiFi provisioning service
print_step "Installing WiFi provisioning service..."
# Power saving makes a weak WiFi connection drop more easily.
printf '[connection]\nwifi.powersave=2\n' | sudo tee /etc/NetworkManager/conf.d/kmp-wifi-powersave.conf > /dev/null

# Allow the pi user to run nmcli, reboot, and the hostname-rename script
# without a password. nmcli is needed to connect to WiFi and tear down the
# setup hotspot; reboot is needed after a successful setup-mode
# reconfiguration or a device rename; set-hostname.sh is scoped to just
# "rename this device" rather than granting broad file-editing sudo access.
SUDOERS_FILE="/etc/sudoers.d/alarm-clock"
if ! sudo grep -q "sbin/shutdown" "$SUDOERS_FILE" 2>/dev/null; then
    echo "pi ALL=(ALL) NOPASSWD: /usr/bin/nmcli, /sbin/reboot, /sbin/shutdown, /home/pi/alarm-clock/scripts/set-hostname.sh" | sudo tee "$SUDOERS_FILE" > /dev/null
    sudo chmod 440 "$SUDOERS_FILE"
    echo "Sudoers entry written to $SUDOERS_FILE"
fi

# The rest needs the app checked out at ~/alarm-clock. On a fresh device this
# script normally runs before the app is deployed — re-run it afterwards.
if [ -f ~/alarm-clock/scripts/wifi-check.service ]; then
    chmod +x ~/alarm-clock/scripts/set-hostname.sh ~/alarm-clock/scripts/wifi-check.sh
    sudo cp ~/alarm-clock/scripts/wifi-check.service /etc/systemd/system/
    sudo systemctl daemon-reload
    sudo systemctl enable wifi-check.service
    echo "wifi-check.service enabled."
else
    print_warning "~/alarm-clock not deployed yet — deploy the app, then re-run this script to enable wifi-check.service and the boot splash"
fi

# Step 16: Hide the boot logs behind a splash screen
if [ -f ~/alarm-clock/scripts/install-quiet-boot.sh ]; then
    print_step "Installing quiet boot and splash screen..."
    # Cosmetic: never let it fail the rest of the setup.
    sudo bash ~/alarm-clock/scripts/install-quiet-boot.sh ||
        print_warning "Quiet boot not installed; the clock will still work"
fi

# Step 17: Verify I2C
print_step "Verifying I2C configuration..."
if sudo i2cdetect -y 1 > /dev/null 2>&1; then
    echo "I2C is working. Connected devices:"
    sudo i2cdetect -y 1
else
    print_warning "I2C not ready. May need a reboot."
fi

# Done
echo ""
echo "=========================================="
echo -e "${GREEN}Setup complete!${NC}"
echo "=========================================="
echo ""
echo "Next steps (see docs/pi-setup.md):"
echo "1. Reboot: sudo reboot"
echo "2. Deploy the app to ~/alarm-clock and run 'npm install' there"
echo "3. Re-run this script to enable the WiFi fallback service and boot splash"
echo "4. Run hw/install-amp.sh, scripts/install-ota.sh, hw/install.sh, then reboot"
echo ""
echo "To manually start X11: startx"
echo "To test I2C devices: sudo i2cdetect -y 1"
echo ""
