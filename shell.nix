{ pkgs ? import <nixpkgs> {} }:

let
  # Cypress is installed by pnpm and ships a prebuilt Electron binary, so the
  # shell only has to provide the system libraries it links against. If Cypress
  # fails with a GLIBC version error, the system glibc is older than the one
  # nixpkgs built these libraries against, and the suite should run through the
  # CI image instead.
  cypressLibs = with pkgs; [
    alsa-lib
    at-spi2-atk
    at-spi2-core
    atk
    cairo
    cups
    dbus
    expat
    fontconfig
    freetype
    gdk-pixbuf
    glib
    gtk3
    libdrm
    libgbm
    libGL
    libnotify
    libpulseaudio
    libxkbcommon
    nspr
    nss
    pango
    mesa
    systemd
    xorg.libX11
    xorg.libXScrnSaver
    xorg.libXcomposite
    libxcursor
    libxdamage
    libxext
    libxfixes
    libxi
    libxrandr
    libxrender
    libxtst
    libxcb
    libxkbfile
    libxshmfence
  ];
in

pkgs.mkShell {
  # nativeBuildInputs for tools, buildInputs for libraries
  nativeBuildInputs = with pkgs; [ 
    # nodejs_24
    pnpm
  ];

  # Essential for Cypress to find graphics drivers on NixOS
  LD_LIBRARY_PATH = pkgs.lib.makeLibraryPath cypressLibs;

  shellHook = ''
    # This usually relates to X11/Wayland communication
    export QT_X11_NO_MITSHM=1
    export _JAVA_AWT_WM_NONREPARENTING=1
    
    echo "Cypress NixOS Environment Ready"
  '';
}
