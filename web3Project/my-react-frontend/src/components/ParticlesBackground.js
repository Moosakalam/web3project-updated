import React, { useCallback, useMemo, useEffect, useState } from 'react';
import Particles, { initParticlesEngine } from "@tsparticles/react";
import { loadSlim } from "@tsparticles/slim";

const ParticlesBackground = () => {
    const [initialized, setInitialized] = useState(false);

    useEffect(() => {
        initParticlesEngine(async (engine) => {
            await loadSlim(engine);
        }).then(() => {
            setInitialized(true);
        });
    }, []);

    const particlesLoaded = useCallback(async container => {
        // You can use this if you need to access the container instance
    }, []);

    const particleOptions = useMemo(() => ({
        background: {
            color: {
                value: "transparent",
            },
        },
        // Lowering the FPS limit can drastically improve performance on low-end devices
        fpsLimit: 40,
        interactivity: {
            events: {
                // Keep click interaction, it's less resource-intensive than hover
                onClick: {
                    enable: true,
                    mode: "push",
                },
                // Removing onHover interactivity is a major performance boost
                onHover: {
                    enable: false,
                },
                resize: true,
            },
            modes: {
                push: {
                    quantity: 2, // Push fewer particles
                },
            },
        },
        particles: {
            color: {
                value: ["#00E0FF", "#A779E9", "#FFFFFF"],
            },
            // Links are extremely performance-intensive. Disabling them is the biggest win.
            links: {
                enable: false,
            },
            collisions: {
                enable: false,
            },
            move: {
                direction: "none",
                enable: true,
                outModes: {
                    default: "out",
                },
                random: true,
                speed: 1, // A slightly faster speed can feel dynamic even with fewer particles
                straight: false,
            },
            // Reduce the number of particles
            number: {
                density: {
                    enable: true,
                    area: 1200, // Give particles more space, reducing the total count
                },
                value: 30, // Lower base number of particles
            },
            opacity: {
                value: {min: 0.3, max: 0.8},
                // Disable opacity animation
                animation: {
                    enable: false,
                },
            },
            shape: {
                type: "circle",
            },
            size: {
                value: { min: 1, max: 3 },
                // Disable size animation
                animation: {
                    enable: false,
                }
            },
            // Shadows are very GPU-intensive. Disabling them helps a lot.
            shadow: {
                enable: false,
            },
        },
        // Disabling retina detection trades a little sharpness for a big performance gain on high-res screens
        detectRetina: false,
    }), []);


    if (!initialized) {
        return null;
    }

    return (
        <Particles
            id="tsparticles"
            loaded={particlesLoaded}
            options={particleOptions}
        />
    );
};

export default ParticlesBackground;