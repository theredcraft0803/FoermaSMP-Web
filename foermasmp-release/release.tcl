if {![info exists env(DISCORD_WEBHOOK_URL)]} {
    puts stderr "ERROR: Discord webhook URL missing!"
    exit 1
}

set webhook $env(DISCORD_WEBHOOK_URL)

set message {{"content":"@everyone Die BlueMap und die Spieler Statistiken Website sind jetzt verfügbar!","allowed_mentions":{"parse":["everyone"]}}}

set source "./CaddyfileRelease"
set target "/etc/caddy/Caddyfile"
set temp "/etc/caddy/Caddyfile.new"

set target_time [clock scan "2026-12-18 18:00:00"]
set current_time [clock seconds]

if {$current_time >= $target_time} {

    puts "Target time reached!"

    if {![file exists $source]} {
        puts stderr "ERROR: Source file not found!"
        exit 1
    }

    puts "Copying new configuration..."

    if {[catch {
        file copy -force $source $temp
    } error]} {
        puts stderr "ERROR copying file: $error"
        exit 1
    }

    puts "Validating configuration..."

    if {[catch {
        exec caddy validate --config $temp
    } error]} {
        puts stderr "ERROR: Invalid configuration!"
        puts stderr $error
        file delete -force $temp
        exit 1
    }

    puts "Configuration valid!"

    if {[catch {
        file rename -force $temp $target
    } error]} {
        puts stderr "ERROR replacing file: $error"
        exit 1
    }

    puts "Configuration replaced!"

    if {[catch {
        exec systemctl reload caddy
    } error]} {
        puts stderr "ERROR reloading Caddy: $error"
        exit 1
    }

    puts "Caddy successfully reloaded!"

    puts "Sending Discord notification..."

    if {[catch {
        exec curl -fsS -X POST $webhook \
            -H "Content-Type: application/json" \
            --data $message
    } error]} {
        puts stderr "ERROR sending Discord notification: $error"
        exit 1
    }

    puts "Release notification sent!"

} else {
    puts "Target time not reached yet."
}

exit 0
