#!/usr/bin/env python3
"""Register frock in the current user's Linux desktop session."""
import os
from pathlib import Path
import shutil
import subprocess

APP_ID = "io.moyu.Canvas"
PROJECT = Path(__file__).resolve().parents[1]
DATA_HOME = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share")


def exec_argument(path):
    # Exec quoting is parsed after Desktop Entry string escaping.
    argument = "".join(f"\\{char}" if char in '\\"$`' else char for char in str(path))
    argument = argument.replace("%", "%%").replace("\\", "\\\\").replace("\n", "\\n").replace("\t", "\\t")
    return f'"{argument}"'


def desktop_directory():
    if shutil.which("xdg-user-dir"):
        result = subprocess.run(["xdg-user-dir", "DESKTOP"], capture_output=True, text=True, check=False)
        if result.returncode == 0 and result.stdout.rstrip("\n"):
            return Path(result.stdout.rstrip("\n"))
    return Path.home() / "Desktop"


def main():
    if not (PROJECT / "dist" / "index.html").is_file():
        raise SystemExit("请先构建白板界面（npm run build），再安装桌面入口。")

    command = Path.home() / ".local" / "bin" / "clock."
    command.parent.mkdir(parents=True, exist_ok=True)
    try:
        command.symlink_to(PROJECT / "launch.sh")
    except FileExistsError:
        pass
    if command.is_symlink() and command.resolve() == PROJECT / "launch.sh":
        print(f"终端入口：{command}")
    else:
        print(f"已有同名终端入口，已保留：{command}")

    icon = DATA_HOME / "icons" / "hicolor" / "scalable" / "apps" / f"{APP_ID}-frock-symbol.svg"
    icon.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(PROJECT / "desktop" / f"{APP_ID}.svg", icon)

    entry = f"""[Desktop Entry]
Type=Application
Name=frock
GenericName=白板
Comment=整理卡片、分组和连线
Exec={exec_argument(PROJECT / "launch.sh")}
Icon={icon}
Terminal=false
Categories=Office;
Keywords=白板;画布;思维导图;Canvas;
StartupNotify=true
StartupWMClass={APP_ID}
"""
    applications = DATA_HOME / "applications"
    applications.mkdir(parents=True, exist_ok=True)
    menu_entry = applications / f"{APP_ID}.desktop"
    menu_entry.write_text(entry, encoding="utf-8")
    print(f"应用菜单入口：{menu_entry}")

    desktop = desktop_directory()
    if desktop.resolve() == Path.home().resolve():
        print("系统未设置独立桌面目录。可以从应用菜单搜索「frock」。")
        return
    desktop.mkdir(parents=True, exist_ok=True)
    shortcut = desktop / "frock.desktop"
    if not shortcut.exists():
        expected_exec = f"Exec={exec_argument(PROJECT / 'launch.sh')}"
        for old_name in ("自由主义的时钟", "墨屿白板"):
            previous = desktop / f"{old_name}.desktop"
            if previous.is_file() and not previous.is_symlink() and expected_exec in previous.read_text(encoding="utf-8").splitlines():
                previous.rename(shortcut)
                break
    shortcut.write_text(entry, encoding="utf-8")
    shortcut.chmod(0o755)
    print(f"桌面图标：{shortcut}")
    if not shutil.which("gio") or subprocess.run(
        ["gio", "set", str(shortcut), "metadata::trusted", "true"], check=False, capture_output=True
    ).returncode:
        print("如果桌面图标显示为未受信任，请右键选择「允许启动」。")


if __name__ == "__main__":
    main()
