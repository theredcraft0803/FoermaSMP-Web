set source "./CaddyfileRelease"
set target "/etc/caddy/Caddyfile"

set target_time [clock scan "2026-12-18 18:00:00"]
set current_time [clock seconds]

if {$current_time >= $target_time} {

    puts "Target time reached!"
    puts "Replacing Caddy configuration..."

    if {![file exists $source]} {
        puts stderr "ERROR: Source file not found!"
        exit 1
    }

    if {[catch {
        file copy -force $source $target
    } error]} {
        puts stderr "ERROR replacing file: $error"
        exit 1
    }

    puts "Configuration replaced!"

    if {[catch {
        exec caddy validate --config $target
    } error]} {
        puts stderr "ERROR: Invalid Caddy configuration!"
        puts stderr $error
        exit 1
    }

    if {[catch {
        exec systemctl reload caddy
    } error]} {
        puts stderr "ERROR reloading Caddy: $error"
        exit 1
    }

    puts "Caddy successfully reloaded!"

} else {
    puts "Target time not reached yet."
}

exit 0
