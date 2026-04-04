from __future__ import annotations

import argparse
import json
import shutil
import string
import subprocess
import sys
import uuid
from pathlib import Path

from dotenv import dotenv_values


AGENTS_DIR = Path(__file__).resolve().parents[1]
ENV_FILE = AGENTS_DIR / ".env"
DOCKERFILE = AGENTS_DIR / "Dockerfile"
DEFAULT_APP_NAME = "placement-agent"
DEFAULT_ENV_NAME = "placement-agent-env"
DEFAULT_IMAGE_NAME = "placement-agent"
DEFAULT_CPU = "2.0"
DEFAULT_MEMORY = "4.0Gi"
DEFAULT_MIN_REPLICAS = "2"
DEFAULT_MAX_REPLICAS = "4"
DEFAULT_WORKLOAD_PROFILE_TYPE = "D4"
DEFAULT_WORKLOAD_PROFILE_MIN_NODES = "1"
DEFAULT_WORKLOAD_PROFILE_MAX_NODES = "2"
AZ_FALLBACK = Path("/opt/homebrew/bin/az")

REQUIRED_ENV_KEYS = [
    "DATABASE_URL",
    "LIVEKIT_URL",
    "LIVEKIT_API_KEY",
    "LIVEKIT_API_SECRET",
    "AZURE_OPENAI_ENDPOINT",
    "AZURE_OPENAI_API_KEY",
    "OPENAI_API_VERSION",
    "AZURE_OPENAI_LLM_DEPLOYMENT",
    "AZURE_OPENAI_PRIMARY_SCORING_DEPLOYMENT",
    "AZURE_OPENAI_SECONDARY_SCORING_DEPLOYMENT",
    "AZURE_SPEECH_KEY",
    "AZURE_SPEECH_REGION",
]


def resolve_az_binary() -> str:
    discovered = shutil.which("az")
    if discovered:
        return discovered
    if AZ_FALLBACK.exists():
        return str(AZ_FALLBACK)
    raise FileNotFoundError("Azure CLI binary was not found.")


def run(
    az_bin: str,
    args: list[str],
    *,
    capture_output: bool = False,
) -> subprocess.CompletedProcess[str]:
    command = [az_bin, *args]
    return subprocess.run(
        command,
        check=True,
        text=True,
        capture_output=capture_output,
    )


def run_json(az_bin: str, args: list[str]) -> object:
    completed = run(az_bin, [*args, "-o", "json"], capture_output=True)
    return json.loads(completed.stdout or "null")


def load_env() -> dict[str, str]:
    values = {
        key: value
        for key, value in dotenv_values(ENV_FILE).items()
        if isinstance(key, str) and isinstance(value, str)
    }
    missing = [key for key in REQUIRED_ENV_KEYS if not values.get(key)]
    if missing:
        raise ValueError(f"Missing required env keys in {ENV_FILE}: {', '.join(missing)}")
    return values


def ensure_provider(az_bin: str, namespace: str) -> None:
    print(f"Ensuring provider {namespace} is registered...")
    run(az_bin, ["provider", "register", "--namespace", namespace, "--wait"])


def ensure_containerapp_extension(az_bin: str) -> None:
    print("Ensuring Azure Container Apps CLI extension is installed...")
    run(az_bin, ["extension", "add", "--name", "containerapp", "--upgrade", "--yes"])


def get_subscription_id(az_bin: str) -> str:
    account = run_json(az_bin, ["account", "show"])
    if not isinstance(account, dict) or not account.get("id"):
        raise RuntimeError("Unable to determine Azure subscription id.")
    return str(account["id"])


def normalize_region(value: str) -> str:
    return value.strip().lower().replace(" ", "")


def ensure_acr_name(az_bin: str, desired_prefix: str) -> str:
    base = "".join(ch for ch in desired_prefix.lower() if ch.isalnum())
    if len(base) < 5:
        base = f"{base}acrprod"
    base = base[:40]

    availability = run_json(az_bin, ["acr", "check-name", "--name", base])
    if isinstance(availability, dict) and availability.get("nameAvailable"):
        return base

    for _ in range(8):
        suffix = uuid.uuid4().hex[:6]
        candidate = f"{base}{suffix}"[:50]
        availability = run_json(az_bin, ["acr", "check-name", "--name", candidate])
        if isinstance(availability, dict) and availability.get("nameAvailable"):
            return candidate

    raise RuntimeError("Unable to find an available Azure Container Registry name.")


def acr_exists(az_bin: str, resource_group: str, acr_name: str) -> bool:
    completed = subprocess.run(
        [az_bin, "acr", "show", "--resource-group", resource_group, "--name", acr_name],
        text=True,
        capture_output=True,
    )
    return completed.returncode == 0


def env_exists(az_bin: str, resource_group: str, env_name: str) -> bool:
    completed = subprocess.run(
        [
            az_bin,
            "resource",
            "show",
            "--resource-group",
            resource_group,
            "--resource-type",
            "Microsoft.App/managedEnvironments",
            "--name",
            env_name,
        ],
        text=True,
        capture_output=True,
    )
    return completed.returncode == 0


def app_exists(az_bin: str, resource_group: str, app_name: str) -> bool:
    completed = subprocess.run(
        [
            az_bin,
            "resource",
            "show",
            "--resource-group",
            resource_group,
            "--resource-type",
            "Microsoft.App/containerApps",
            "--name",
            app_name,
        ],
        text=True,
        capture_output=True,
    )
    return completed.returncode == 0


def workload_profile_exists(
    az_bin: str,
    resource_group: str,
    env_name: str,
    workload_profile_name: str,
) -> bool:
    profiles = run_json(
        az_bin,
        [
            "containerapp",
            "env",
            "workload-profile",
            "list",
            "--resource-group",
            resource_group,
            "--name",
            env_name,
        ],
    )
    if not isinstance(profiles, list):
        return False

    for profile in profiles:
        if not isinstance(profile, dict):
            continue
        name = profile.get("name")
        properties = profile.get("properties")
        properties_name = properties.get("name") if isinstance(properties, dict) else None
        if workload_profile_name in {name, properties_name}:
            return True

    return False


def build_secret_items(env_values: dict[str, str]) -> tuple[list[str], list[str]]:
    secrets = {
        "dburl": env_values["DATABASE_URL"],
        "lkkey": env_values["LIVEKIT_API_KEY"],
        "lksec": env_values["LIVEKIT_API_SECRET"],
        "aoaikey": env_values["AZURE_OPENAI_API_KEY"],
        "speechkey": env_values["AZURE_SPEECH_KEY"],
    }
    secret_items = [f"{key}={value}" for key, value in secrets.items()]
    env_var_items = [
        "DATABASE_URL=secretref:dburl",
        f"LIVEKIT_URL={env_values['LIVEKIT_URL']}",
        "LIVEKIT_API_KEY=secretref:lkkey",
        "LIVEKIT_API_SECRET=secretref:lksec",
        f"AZURE_OPENAI_ENDPOINT={env_values['AZURE_OPENAI_ENDPOINT']}",
        "AZURE_OPENAI_API_KEY=secretref:aoaikey",
        f"OPENAI_API_VERSION={env_values['OPENAI_API_VERSION']}",
        f"AZURE_OPENAI_LLM_DEPLOYMENT={env_values['AZURE_OPENAI_LLM_DEPLOYMENT']}",
        (
            "AZURE_OPENAI_PRIMARY_SCORING_DEPLOYMENT="
            f"{env_values['AZURE_OPENAI_PRIMARY_SCORING_DEPLOYMENT']}"
        ),
        (
            "AZURE_OPENAI_SECONDARY_SCORING_DEPLOYMENT="
            f"{env_values['AZURE_OPENAI_SECONDARY_SCORING_DEPLOYMENT']}"
        ),
        "AZURE_SPEECH_KEY=secretref:speechkey",
        f"AZURE_SPEECH_REGION={env_values['AZURE_SPEECH_REGION']}",
        f"PLACEMENT_AGENT_VOICE={env_values.get('PLACEMENT_AGENT_VOICE', 'en-IN-NeerjaNeural')}",
        (
            "PLACEMENT_AGENT_PROMPT_VERSION="
            f"{env_values.get('PLACEMENT_AGENT_PROMPT_VERSION', 'azure_interview_v2')}"
        ),
        (
            "PLACEMENT_AGENT_CONTROL_MODEL_VERSION="
            f"{env_values.get('PLACEMENT_AGENT_CONTROL_MODEL_VERSION', 'heuristic_controller_v1')}"
        ),
        (
            "PLACEMENT_AGENT_IDLE_PROCESSES="
            f"{env_values.get('PLACEMENT_AGENT_IDLE_PROCESSES', '1')}"
        ),
        (
            "PLACEMENT_AGENT_LOG_LEVEL="
            f"{env_values.get('PLACEMENT_AGENT_LOG_LEVEL', 'INFO')}"
        ),
        (
            "PLACEMENT_PARTICIPANT_WAIT_SECONDS="
            f"{env_values.get('PLACEMENT_PARTICIPANT_WAIT_SECONDS', '20')}"
        ),
        (
            "PLACEMENT_REPORT_TEMPERATURE="
            f"{env_values.get('PLACEMENT_REPORT_TEMPERATURE', '0.2')}"
        ),
        (
            "PLACEMENT_STT_SEGMENTATION_SILENCE_TIMEOUT_MS="
            f"{env_values.get('PLACEMENT_STT_SEGMENTATION_SILENCE_TIMEOUT_MS', '650')}"
        ),
        (
            "PLACEMENT_TTS_PROSODY_RATE="
            f"{env_values.get('PLACEMENT_TTS_PROSODY_RATE', '1.08')}"
        ),
        (
            "PLACEMENT_ENDPOINTING_MIN_DELAY="
            f"{env_values.get('PLACEMENT_ENDPOINTING_MIN_DELAY', '0.35')}"
        ),
        (
            "PLACEMENT_ENDPOINTING_MAX_DELAY="
            f"{env_values.get('PLACEMENT_ENDPOINTING_MAX_DELAY', '1.8')}"
        ),
        (
            "PLACEMENT_INTERRUPTION_MIN_DURATION="
            f"{env_values.get('PLACEMENT_INTERRUPTION_MIN_DURATION', '0.6')}"
        ),
        (
            "PLACEMENT_INTERRUPTION_MIN_WORDS="
            f"{env_values.get('PLACEMENT_INTERRUPTION_MIN_WORDS', '1')}"
        ),
        (
            "PLACEMENT_FALSE_INTERRUPTION_TIMEOUT="
            f"{env_values.get('PLACEMENT_FALSE_INTERRUPTION_TIMEOUT', '1.0')}"
        ),
        (
            "PLACEMENT_MIN_CONSECUTIVE_SPEECH_DELAY="
            f"{env_values.get('PLACEMENT_MIN_CONSECUTIVE_SPEECH_DELAY', '0.05')}"
        ),
        (
            "PLACEMENT_PREEMPTIVE_GENERATION="
            f"{env_values.get('PLACEMENT_PREEMPTIVE_GENERATION', 'false')}"
        ),
    ]
    return secret_items, env_var_items


def main() -> int:
    parser = argparse.ArgumentParser(description="Deploy the placement agent to Azure Container Apps.")
    parser.add_argument("--resource-group", default="rg-hinoun")
    parser.add_argument("--location", default=None)
    parser.add_argument("--environment-name", default=DEFAULT_ENV_NAME)
    parser.add_argument("--app-name", default=DEFAULT_APP_NAME)
    parser.add_argument("--acr-name", default=None)
    parser.add_argument("--image-tag", default=None)
    parser.add_argument("--cpu", default=DEFAULT_CPU)
    parser.add_argument("--memory", default=DEFAULT_MEMORY)
    parser.add_argument("--min-replicas", default=DEFAULT_MIN_REPLICAS)
    parser.add_argument("--max-replicas", default=DEFAULT_MAX_REPLICAS)
    parser.add_argument("--workload-profile-name", default=None)
    parser.add_argument("--workload-profile-type", default=None)
    parser.add_argument("--workload-profile-min-nodes", default=None)
    parser.add_argument("--workload-profile-max-nodes", default=None)
    args = parser.parse_args()

    az_bin = resolve_az_binary()
    env_values = load_env()
    location = normalize_region(
        args.location
        or env_values.get("AZURE_CONTAINERAPPS_LOCATION")
        or env_values["AZURE_SPEECH_REGION"]
    )
    workload_profile_name = (
        args.workload_profile_name
        or env_values.get("AZURE_CONTAINERAPPS_WORKLOAD_PROFILE_NAME")
    )
    workload_profile_min_nodes = (
        args.workload_profile_min_nodes
        or env_values.get("AZURE_CONTAINERAPPS_WORKLOAD_PROFILE_MIN_NODES")
        or DEFAULT_WORKLOAD_PROFILE_MIN_NODES
    )
    workload_profile_max_nodes = (
        args.workload_profile_max_nodes
        or env_values.get("AZURE_CONTAINERAPPS_WORKLOAD_PROFILE_MAX_NODES")
        or DEFAULT_WORKLOAD_PROFILE_MAX_NODES
    )
    workload_profile_type = (
        args.workload_profile_type
        or env_values.get("AZURE_CONTAINERAPPS_WORKLOAD_PROFILE_TYPE")
        or (DEFAULT_WORKLOAD_PROFILE_TYPE if workload_profile_name else None)
    )
    subscription_id = get_subscription_id(az_bin)

    ensure_containerapp_extension(az_bin)
    ensure_provider(az_bin, "Microsoft.App")
    ensure_provider(az_bin, "Microsoft.OperationalInsights")
    ensure_provider(az_bin, "Microsoft.ContainerRegistry")

    acr_name = args.acr_name or ensure_acr_name(az_bin, f"hinounagent{subscription_id[-6:]}")
    image_tag = args.image_tag or uuid.uuid4().hex[:12]

    print(f"Using resource group: {args.resource_group}")
    print(f"Using location: {location}")
    print(f"Using Container Apps environment: {args.environment_name}")
    print(f"Using container app name: {args.app_name}")
    print(f"Using ACR name: {acr_name}")
    print(f"Using image tag: {image_tag}")
    if workload_profile_name:
        print(
            "Using workload profile: "
            f"{workload_profile_name} ({workload_profile_type}), "
            f"nodes {workload_profile_min_nodes}-{workload_profile_max_nodes}"
        )

    if not acr_exists(az_bin, args.resource_group, acr_name):
        print("Creating Azure Container Registry...")
        run(
            az_bin,
            [
                "acr",
                "create",
                "--resource-group",
                args.resource_group,
                "--name",
                acr_name,
                "--location",
                location,
                "--sku",
                "Basic",
                "--admin-enabled",
                "true",
            ],
        )
    else:
        print("Azure Container Registry already exists.")

    if not env_exists(az_bin, args.resource_group, args.environment_name):
        print("Creating Azure Container Apps environment...")
        run(
            az_bin,
            [
                "containerapp",
                "env",
                "create",
                "--resource-group",
                args.resource_group,
                "--name",
                args.environment_name,
                "--location",
                location,
            ],
        )
    else:
        print("Azure Container Apps environment already exists.")

    if workload_profile_name and workload_profile_type:
        if workload_profile_exists(
            az_bin,
            args.resource_group,
            args.environment_name,
            workload_profile_name,
        ):
            print(f"Workload profile {workload_profile_name} already exists.")
        else:
            print(f"Adding workload profile {workload_profile_name} ({workload_profile_type})...")
            run(
                az_bin,
                [
                    "containerapp",
                    "env",
                    "workload-profile",
                    "add",
                    "--resource-group",
                    args.resource_group,
                    "--name",
                    args.environment_name,
                    "--workload-profile-name",
                    workload_profile_name,
                    "--workload-profile-type",
                    workload_profile_type,
                    "--min-nodes",
                    workload_profile_min_nodes,
                    "--max-nodes",
                    workload_profile_max_nodes,
                ],
            )

    print("Building image in Azure Container Registry...")
    run(
        az_bin,
        [
            "acr",
            "build",
            "--registry",
            acr_name,
            "--image",
            f"{DEFAULT_IMAGE_NAME}:{image_tag}",
            "--file",
            str(DOCKERFILE),
            str(AGENTS_DIR),
        ],
    )

    acr_server = run_json(
        az_bin,
        [
            "acr",
            "show",
            "--resource-group",
            args.resource_group,
            "--name",
            acr_name,
            "--query",
            "{loginServer:loginServer}",
        ],
    )
    if not isinstance(acr_server, dict) or not acr_server.get("loginServer"):
        raise RuntimeError("Unable to resolve ACR login server.")
    login_server = str(acr_server["loginServer"])

    credentials = run_json(
        az_bin,
        [
            "acr",
            "credential",
            "show",
            "--name",
            acr_name,
        ],
    )
    if not isinstance(credentials, dict):
        raise RuntimeError("Unable to resolve ACR credentials.")
    username = str(credentials["username"])
    password = str(credentials["passwords"][0]["value"])

    secret_items, env_var_items = build_secret_items(env_values)
    image_ref = f"{login_server}/{DEFAULT_IMAGE_NAME}:{image_tag}"

    if not app_exists(az_bin, args.resource_group, args.app_name):
        print("Creating Azure Container App...")
        create_args = [
            "containerapp",
            "create",
            "--resource-group",
            args.resource_group,
            "--name",
            args.app_name,
            "--environment",
            args.environment_name,
            "--image",
            image_ref,
            "--registry-server",
            login_server,
            "--registry-username",
            username,
            "--registry-password",
            password,
            "--cpu",
            args.cpu,
            "--memory",
            args.memory,
            "--min-replicas",
            args.min_replicas,
            "--max-replicas",
            args.max_replicas,
            "--revisions-mode",
            "single",
            "--secrets",
            *secret_items,
            "--env-vars",
            *env_var_items,
        ]
        if workload_profile_name:
            create_args.extend(["--workload-profile-name", workload_profile_name])
        run(
            az_bin,
            create_args,
        )
    else:
        print("Updating Azure Container App secrets...")
        run(
            az_bin,
            [
                "containerapp",
                "secret",
                "set",
                "--resource-group",
                args.resource_group,
                "--name",
                args.app_name,
                "--secrets",
                *secret_items,
            ],
        )
        print("Updating Azure Container App registry credentials...")
        run(
            az_bin,
            [
                "containerapp",
                "registry",
                "set",
                "--resource-group",
                args.resource_group,
                "--name",
                args.app_name,
                "--server",
                login_server,
                "--username",
                username,
                "--password",
                password,
            ],
        )
        print("Updating Azure Container App image and env vars...")
        update_args = [
            "containerapp",
            "update",
            "--resource-group",
            args.resource_group,
            "--name",
            args.app_name,
            "--image",
            image_ref,
            "--cpu",
            args.cpu,
            "--memory",
            args.memory,
            "--min-replicas",
            args.min_replicas,
            "--max-replicas",
            args.max_replicas,
            "--replace-env-vars",
            *env_var_items,
        ]
        if workload_profile_name:
            update_args.extend(["--workload-profile-name", workload_profile_name])
        run(
            az_bin,
            update_args,
        )

    container_app = run_json(
        az_bin,
        [
            "containerapp",
            "show",
            "--resource-group",
            args.resource_group,
            "--name",
            args.app_name,
        ],
    )
    latest_revision = None
    running_status = None
    if isinstance(container_app, dict):
        latest_revision = container_app.get("properties", {}).get("latestRevisionName")
        running_status = container_app.get("properties", {}).get("runningStatus")

    print("\nDeployment complete.")
    print(f"Container app: {args.app_name}")
    print(f"Image: {image_ref}")
    print(f"Latest revision: {latest_revision}")
    print(f"Running status: {running_status}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
